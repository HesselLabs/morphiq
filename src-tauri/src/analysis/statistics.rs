use crate::models::{ObjectMeasurement, Statistics};

pub fn percentile(sorted: &[f64], probability: f64) -> Option<f64> {
    if sorted.is_empty() {
        return None;
    }
    if sorted.len() == 1 {
        return Some(sorted[0]);
    }
    let position = probability.clamp(0.0, 1.0) * (sorted.len() - 1) as f64;
    let lower = position.floor() as usize;
    let upper = position.ceil() as usize;
    let fraction = position - lower as f64;
    Some(sorted[lower] + (sorted[upper] - sorted[lower]) * fraction)
}

pub fn calculate_statistics(
    measurements: &[ObjectMeasurement],
    analyzed_area_pixels: u64,
) -> Statistics {
    let included: Vec<&ObjectMeasurement> =
        measurements.iter().filter(|item| !item.excluded).collect();
    let mut diameters: Vec<f64> = included
        .iter()
        .map(|item| item.equivalent_diameter)
        .collect();
    diameters.sort_by(f64::total_cmp);
    let objects = diameters.len();
    let mean = if objects > 0 {
        Some(diameters.iter().sum::<f64>() / objects as f64)
    } else {
        None
    };
    let std_dev = mean.map(|mean_value| {
        (diameters
            .iter()
            .map(|value| (value - mean_value).powi(2))
            .sum::<f64>()
            / objects as f64)
            .sqrt()
    });
    let target_pixels: u64 = included.iter().map(|item| item.pixel_area).sum();
    let diameter_unit = measurements
        .first()
        .map(|item| item.diameter_unit.clone())
        .unwrap_or_else(|| "px".into());

    Statistics {
        objects,
        mean,
        median: percentile(&diameters, 0.5),
        std_dev,
        d10: percentile(&diameters, 0.1),
        d50: percentile(&diameters, 0.5),
        d90: percentile(&diameters, 0.9),
        area_fraction_percent: if analyzed_area_pixels > 0 {
            target_pixels as f64 / analyzed_area_pixels as f64 * 100.0
        } else {
            0.0
        },
        diameter_unit,
        distribution_basis: "number".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::percentile;

    #[test]
    fn calculates_interpolated_d10_d50_d90() {
        let values = [1.0, 2.0, 3.0, 4.0, 5.0];
        assert_eq!(percentile(&values, 0.1), Some(1.4));
        assert_eq!(percentile(&values, 0.5), Some(3.0));
        assert_eq!(percentile(&values, 0.9), Some(4.6));
    }
}
