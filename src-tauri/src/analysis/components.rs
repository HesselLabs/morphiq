use std::collections::VecDeque;

use crate::models::Roi;

#[derive(Debug, Clone)]
pub struct Component {
    pub id: u32,
    pub pixel_area: u64,
    pub min_x: u32,
    pub min_y: u32,
    pub max_x: u32,
    pub max_y: u32,
    pub sum_x: f64,
    pub sum_y: f64,
    pub perimeter_edges: u64,
    pub touches_border: bool,
}

pub fn connected_components(
    mask: &[u8],
    width: u32,
    height: u32,
    roi: Roi,
) -> (Vec<u32>, Vec<Component>) {
    let mut labels = vec![0_u32; width as usize * height as usize];
    let mut components = Vec::new();
    let mut next_id = 1_u32;
    let mut queue = VecDeque::new();
    let roi_right = roi.x + roi.width - 1;
    let roi_bottom = roi.y + roi.height - 1;

    for y in roi.y..=roi_bottom {
        for x in roi.x..=roi_right {
            let index = y as usize * width as usize + x as usize;
            if mask[index] == 0 || labels[index] != 0 {
                continue;
            }
            labels[index] = next_id;
            queue.push_back((x, y));
            let mut component = Component {
                id: next_id,
                pixel_area: 0,
                min_x: x,
                min_y: y,
                max_x: x,
                max_y: y,
                sum_x: 0.0,
                sum_y: 0.0,
                perimeter_edges: 0,
                touches_border: false,
            };

            while let Some((cx, cy)) = queue.pop_front() {
                component.pixel_area += 1;
                component.min_x = component.min_x.min(cx);
                component.min_y = component.min_y.min(cy);
                component.max_x = component.max_x.max(cx);
                component.max_y = component.max_y.max(cy);
                component.sum_x += f64::from(cx) + 0.5;
                component.sum_y += f64::from(cy) + 0.5;
                component.touches_border |=
                    cx == roi.x || cx == roi_right || cy == roi.y || cy == roi_bottom;

                for (dx, dy) in [(0_i32, -1_i32), (1, 0), (0, 1), (-1, 0)] {
                    let nx = cx as i32 + dx;
                    let ny = cy as i32 + dy;
                    if nx < roi.x as i32
                        || ny < roi.y as i32
                        || nx > roi_right as i32
                        || ny > roi_bottom as i32
                        || mask[ny as usize * width as usize + nx as usize] == 0
                    {
                        component.perimeter_edges += 1;
                    }
                }

                for dy in -1_i32..=1 {
                    for dx in -1_i32..=1 {
                        if dx == 0 && dy == 0 {
                            continue;
                        }
                        let nx = cx as i32 + dx;
                        let ny = cy as i32 + dy;
                        if nx < roi.x as i32
                            || ny < roi.y as i32
                            || nx > roi_right as i32
                            || ny > roi_bottom as i32
                        {
                            continue;
                        }
                        let neighbor = ny as usize * width as usize + nx as usize;
                        if mask[neighbor] != 0 && labels[neighbor] == 0 {
                            labels[neighbor] = next_id;
                            queue.push_back((nx as u32, ny as u32));
                        }
                    }
                }
            }

            components.push(component);
            next_id += 1;
        }
    }
    (labels, components)
}

#[cfg(test)]
mod tests {
    use super::connected_components;
    use crate::analysis::measurement::equivalent_diameter;
    use crate::models::Roi;

    #[test]
    fn finds_two_synthetic_objects() {
        let mut mask = vec![0_u8; 7 * 5];
        mask[8] = 1;
        mask[9] = 1;
        mask[3 * 7 + 5] = 1;
        let roi = Roi {
            x: 0,
            y: 0,
            width: 7,
            height: 5,
        };
        let (_, components) = connected_components(&mask, 7, 5, roi);
        assert_eq!(components.len(), 2);
        assert_eq!(components[0].pixel_area, 2);
        assert_eq!(components[1].pixel_area, 1);
    }

    #[test]
    fn marks_roi_edge_as_border() {
        let mut mask = vec![0_u8; 25];
        mask[2 * 5 + 1] = 1;
        let roi = Roi {
            x: 1,
            y: 1,
            width: 3,
            height: 3,
        };
        let (_, components) = connected_components(&mask, 5, 5, roi);
        assert!(components[0].touches_border);
    }

    #[test]
    fn measures_known_radius_circle_with_raster_tolerance() {
        let (width, height) = (240_u32, 200_u32);
        let (cx, cy, radius) = (120_i32, 100_i32, 50_i32);
        let mut mask = vec![0_u8; width as usize * height as usize];
        for y in 0..height as i32 {
            for x in 0..width as i32 {
                if (x - cx).pow(2) + (y - cy).pow(2) <= radius.pow(2) {
                    mask[y as usize * width as usize + x as usize] = 1;
                }
            }
        }
        let roi = Roi {
            x: 0,
            y: 0,
            width,
            height,
        };
        let (_, components) = connected_components(&mask, width, height, roi);
        assert_eq!(components.len(), 1);
        let diameter = equivalent_diameter(components[0].pixel_area as f64);
        assert!((diameter - 100.0).abs() < 1.0, "diameter was {diameter}");
        assert!(!components[0].touches_border);
    }

    #[test]
    fn ellipse_and_touching_circles_have_expected_component_topology() {
        let (width, height) = (160_u32, 100_u32);
        let mut ellipse = vec![0_u8; width as usize * height as usize];
        for y in 0..height as i32 {
            for x in 0..width as i32 {
                let dx = (x - 80) as f64 / 30.0;
                let dy = (y - 50) as f64 / 12.0;
                if dx * dx + dy * dy <= 1.0 {
                    ellipse[y as usize * width as usize + x as usize] = 1;
                }
            }
        }
        let roi = Roi {
            x: 0,
            y: 0,
            width,
            height,
        };
        let (_, components) = connected_components(&ellipse, width, height, roi);
        assert_eq!(components.len(), 1);
        assert_eq!(components[0].max_x - components[0].min_x + 1, 61);
        assert_eq!(components[0].max_y - components[0].min_y + 1, 25);

        let mut touching = vec![0_u8; width as usize * height as usize];
        for y in 0..height as i32 {
            for x in 0..width as i32 {
                let left = (x - 65).pow(2) + (y - 50).pow(2) <= 20_i32.pow(2);
                let right = (x - 95).pow(2) + (y - 50).pow(2) <= 20_i32.pow(2);
                touching[y as usize * width as usize + x as usize] = u8::from(left || right);
            }
        }
        let (_, components) = connected_components(&touching, width, height, roi);
        assert_eq!(
            components.len(),
            1,
            "touching targets remain one v0.1 component"
        );
    }
}
