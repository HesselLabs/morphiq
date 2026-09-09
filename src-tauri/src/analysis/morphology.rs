use crate::models::Roi;

fn erode(mask: &[u8], width: u32, height: u32, roi: Roi) -> Vec<u8> {
    let mut output = vec![0_u8; mask.len()];
    for y in roi.y..roi.y + roi.height {
        for x in roi.x..roi.x + roi.width {
            let mut keep = true;
            'neighbors: for dy in -1_i32..=1 {
                for dx in -1_i32..=1 {
                    let nx = x as i32 + dx;
                    let ny = y as i32 + dy;
                    if nx < 0
                        || ny < 0
                        || nx >= width as i32
                        || ny >= height as i32
                        || !roi.contains(nx as u32, ny as u32)
                        || mask[ny as usize * width as usize + nx as usize] == 0
                    {
                        keep = false;
                        break 'neighbors;
                    }
                }
            }
            output[y as usize * width as usize + x as usize] = u8::from(keep);
        }
    }
    output
}

fn dilate(mask: &[u8], width: u32, height: u32, roi: Roi) -> Vec<u8> {
    let mut output = vec![0_u8; mask.len()];
    for y in roi.y..roi.y + roi.height {
        for x in roi.x..roi.x + roi.width {
            let mut set = false;
            'neighbors: for dy in -1_i32..=1 {
                for dx in -1_i32..=1 {
                    let nx = x as i32 + dx;
                    let ny = y as i32 + dy;
                    if nx >= 0
                        && ny >= 0
                        && nx < width as i32
                        && ny < height as i32
                        && roi.contains(nx as u32, ny as u32)
                        && mask[ny as usize * width as usize + nx as usize] != 0
                    {
                        set = true;
                        break 'neighbors;
                    }
                }
            }
            output[y as usize * width as usize + x as usize] = u8::from(set);
        }
    }
    output
}

pub fn cleanup(
    mut mask: Vec<u8>,
    width: u32,
    height: u32,
    roi: Roi,
    opening: u8,
    closing: u8,
) -> Vec<u8> {
    for _ in 0..opening.min(3) {
        mask = dilate(&erode(&mask, width, height, roi), width, height, roi);
    }
    for _ in 0..closing.min(3) {
        mask = erode(&dilate(&mask, width, height, roi), width, height, roi);
    }
    mask
}

#[cfg(test)]
mod tests {
    use super::cleanup;
    use crate::models::Roi;

    #[test]
    fn opening_removes_isolated_pixel() {
        let mut mask = vec![0; 25];
        mask[12] = 1;
        let roi = Roi {
            x: 0,
            y: 0,
            width: 5,
            height: 5,
        };
        assert_eq!(cleanup(mask, 5, 5, roi, 1, 0).iter().sum::<u8>(), 0);
    }
}
