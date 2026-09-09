use std::{
    collections::BTreeMap,
    fs::File,
    io::Cursor,
    path::{Path, PathBuf},
    sync::OnceLock,
};

use ab_glyph::{point, Font, FontArc, GlyphId, PxScale, ScaleFont};
use docx_rs::*;
use font8x8::{UnicodeFonts, BASIC_FONTS};
use image::{imageops::FilterType, DynamicImage, ImageFormat, Rgba, RgbaImage};
use printpdf::{Base64OrRaw, GeneratePdfOptions, PdfDocument, PdfSaveOptions};

use crate::{
    analysis::statistics::calculate_statistics,
    error::{MorphiqError, Result},
    export::overlay_export::render_overlay_image_with_contour_radius,
    models::{
        AnalysisConfig, AnalysisTarget, BackgroundCorrection, ForegroundMode, ImageInfo,
        ObjectMeasurement, ReportFormat, Statistics, ThresholdMethod,
    },
    state::ImageSession,
};

const ACCENT: &str = "167FA5";
const INK: &str = "17232D";
const MUTED: &str = "52606B";
const HAIRLINE: &str = "CBD4DA";
const LIGHT_FILL: &str = "EAF2F5";
const REPORT_IMAGE_MAX_WIDTH: u32 = 4096;
const REPORT_IMAGE_MAX_HEIGHT: u32 = 3072;
const DOCX_FIGURE_WIDTH_EMU: u32 = 5_800_000;
const PDF_FIGURE_MAX_WIDTH_MM: f64 = 176.0;
const PDF_FIGURE_MAX_HEIGHT_MM: f64 = 99.0;

static REPORT_FONT: OnceLock<Option<FontArc>> = OnceLock::new();

pub struct PreparedReport {
    info: ImageInfo,
    config: AnalysisConfig,
    applied_threshold: f64,
    statistics: Statistics,
    original_png: Vec<u8>,
    overlay_png: Vec<u8>,
    chart_png: Vec<u8>,
    image_width: u32,
    image_height: u32,
    chart_width: u32,
    chart_height: u32,
}

#[derive(Clone, Copy)]
struct ReportStrings {
    report_title: &'static str,
    source_image: &'static str,
    image_size: &'static str,
    image_type: &'static str,
    scale: &'static str,
    roi: &'static str,
    summary: &'static str,
    objects: &'static str,
    mean: &'static str,
    median: &'static str,
    std_dev: &'static str,
    d10: &'static str,
    d50: &'static str,
    d90: &'static str,
    area_fraction: &'static str,
    evidence: &'static str,
    original_image: &'static str,
    annotated_image: &'static str,
    distribution: &'static str,
    parameters: &'static str,
    target: &'static str,
    foreground: &'static str,
    threshold: &'static str,
    smoothing: &'static str,
    background: &'static str,
    cleanup: &'static str,
    filters: &'static str,
    scientific_note: &'static str,
    scientific_text: &'static str,
    limited_count: &'static str,
    generated_by: &'static str,
    unset: &'static str,
    full_image: &'static str,
    none: &'static str,
}

impl ReportStrings {
    fn for_locale(locale: &str) -> Self {
        if locale.to_ascii_lowercase().starts_with("zh") {
            Self {
                report_title: "Morphiq 图像定量分析报告",
                source_image: "源图像",
                image_size: "图像尺寸",
                image_type: "图像类型",
                scale: "标定尺度",
                roi: "分析区域",
                summary: "统计摘要",
                objects: "纳入目标数",
                mean: "平均值",
                median: "中位数",
                std_dev: "标准差",
                d10: "D10",
                d50: "D50",
                d90: "D90",
                area_fraction: "二维面积分数",
                evidence: "图像与分割证据",
                original_image: "原始图像",
                annotated_image: "分析标注图（青色：纳入；红色：排除）",
                distribution: "等效圆直径分布",
                parameters: "分析参数",
                target: "分析目标",
                foreground: "前景模式",
                threshold: "阈值",
                smoothing: "平滑",
                background: "背景校正",
                cleanup: "形态学清理",
                filters: "目标筛选",
                scientific_note: "科学说明",
                scientific_text: "本报告中的尺寸是基于二维投影或截面图像得到的表观尺寸，不应自动解释为真实的三维粒径分布。D10、D50、D90 为纳入目标等效圆直径的数量加权百分位数；面积分数为纳入目标像素数占有效分析区域像素数的比例。",
                limited_count: "目标数量较少，分布统计可能不具代表性。",
                generated_by: "由 MorphiQ 离线生成",
                unset: "未设置",
                full_image: "整幅图像",
                none: "无",
            }
        } else {
            Self {
                report_title: "Morphiq Image Analysis Report",
                source_image: "Source image",
                image_size: "Image size",
                image_type: "Image type",
                scale: "Pixel scale",
                roi: "Analysis region",
                summary: "Statistical summary",
                objects: "Included objects",
                mean: "Mean",
                median: "Median",
                std_dev: "Std dev",
                d10: "D10",
                d50: "D50",
                d90: "D90",
                area_fraction: "2D area fraction",
                evidence: "Image and segmentation evidence",
                original_image: "Original image",
                annotated_image: "Annotated analysis image (cyan: included; red: excluded)",
                distribution: "Equivalent circular diameter distribution",
                parameters: "Analysis parameters",
                target: "Analysis target",
                foreground: "Foreground mode",
                threshold: "Threshold",
                smoothing: "Smoothing",
                background: "Background correction",
                cleanup: "Morphological cleanup",
                filters: "Object filters",
                scientific_note: "Scientific note",
                scientific_text: "Measurements are 2D image-based apparent dimensions and should not automatically be interpreted as true 3D particle-size distributions. D10, D50, and D90 are number-weighted percentiles of included-object equivalent circular diameters. Area fraction is the included target-pixel count divided by the valid analyzed-region pixel count.",
                limited_count: "Limited object count; distribution statistics may not be representative.",
                generated_by: "Generated offline by MorphiQ",
                unset: "Unset",
                full_image: "Full image",
                none: "None",
            }
        }
    }
}

pub fn prepare_report(session: &ImageSession) -> Result<PreparedReport> {
    let snapshot = session
        .snapshot
        .as_ref()
        .ok_or_else(|| MorphiqError::Analysis("Run analysis before exporting a report.".into()))?;
    let roi = session.config.roi.unwrap_or(crate::models::Roi {
        x: 0,
        y: 0,
        width: session.info.width,
        height: session.info.height,
    });
    let statistics = calculate_statistics(
        &snapshot.measurements,
        u64::from(roi.width) * u64::from(roi.height),
    );
    // Keep report contours for inspection, but avoid covering small targets with dense IDs.
    let overlay = render_overlay_image_with_contour_radius(session, true, false, 1)?;
    let original = fit_report_image(&session.original_rgba);
    let overlay = fit_report_image(&overlay);
    let chart = render_histogram_chart(
        &snapshot.measurements,
        &statistics,
        &distribution_title(&session.config, false),
    );
    let image_width = original.width();
    let image_height = original.height();
    let chart_width = chart.width();
    let chart_height = chart.height();

    Ok(PreparedReport {
        info: session.info.clone(),
        config: session.config.clone(),
        applied_threshold: snapshot.applied_threshold,
        statistics,
        original_png: encode_png(original)?,
        overlay_png: encode_png(overlay)?,
        chart_png: encode_png(chart)?,
        image_width,
        image_height,
        chart_width,
        chart_height,
    })
}

pub fn export_report(
    path: &Path,
    report: &PreparedReport,
    format: ReportFormat,
    locale: &str,
) -> Result<()> {
    match format {
        ReportFormat::Docx => export_docx(path, report, locale),
        ReportFormat::Pdf => export_pdf(path, report, locale),
    }
}

fn fit_report_image(image: &RgbaImage) -> RgbaImage {
    let scale = (REPORT_IMAGE_MAX_WIDTH as f64 / image.width() as f64)
        .min(REPORT_IMAGE_MAX_HEIGHT as f64 / image.height() as f64)
        .min(1.0);
    if scale >= 1.0 {
        return image.clone();
    }
    let width = (image.width() as f64 * scale).round().max(1.0) as u32;
    let height = (image.height() as f64 * scale).round().max(1.0) as u32;
    image::imageops::resize(image, width, height, FilterType::Lanczos3)
}

fn encode_png(image: RgbaImage) -> Result<Vec<u8>> {
    let mut cursor = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(image).write_to(&mut cursor, ImageFormat::Png)?;
    Ok(cursor.into_inner())
}

fn histogram(values: &[f64]) -> Option<(f64, f64, Vec<usize>)> {
    if values.is_empty() {
        return None;
    }
    let min = values.iter().copied().fold(f64::INFINITY, f64::min);
    let max = values.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let count = ((values.len() as f64).log2() + 1.0).ceil() as usize;
    let count = count.clamp(6, 50);
    let span = if max > min {
        max - min
    } else {
        min.abs().max(1.0) * 0.1
    };
    let step = span / count as f64;
    let mut buckets = vec![0_usize; count];
    for value in values {
        let index = (((value - min) / step).floor() as usize).min(count - 1);
        buckets[index] += 1;
    }
    Some((min, min + span, buckets))
}

fn render_histogram_chart(
    measurements: &[ObjectMeasurement],
    statistics: &Statistics,
    title: &str,
) -> RgbaImage {
    const WIDTH: u32 = 2400;
    const HEIGHT: u32 = 1300;
    const LEFT: u32 = 190;
    const TOP: u32 = 220;
    const RIGHT: u32 = 90;
    const BOTTOM: u32 = 200;
    let mut image = RgbaImage::from_pixel(WIDTH, HEIGHT, Rgba([247, 249, 250, 255]));
    fill_rect(
        &mut image,
        LEFT,
        TOP,
        WIDTH - LEFT - RIGHT,
        HEIGHT - TOP - BOTTOM,
        Rgba([255, 255, 255, 255]),
    );
    draw_text(
        &mut image,
        88,
        54,
        &ascii_text(title),
        3,
        Rgba([23, 35, 45, 255]),
    );
    draw_text(
        &mut image,
        90,
        132,
        &format!("Number-weighted | N={} | Auto bins", statistics.objects),
        2,
        Rgba([82, 96, 107, 255]),
    );

    let values: Vec<f64> = measurements
        .iter()
        .filter(|item| !item.excluded)
        .map(|item| item.equivalent_diameter)
        .collect();
    let plot_width = WIDTH - LEFT - RIGHT;
    let plot_height = HEIGHT - TOP - BOTTOM;
    let Some((min, max, buckets)) = histogram(&values) else {
        draw_text(
            &mut image,
            LEFT + 650,
            TOP + 390,
            "No included objects",
            3,
            Rgba([82, 96, 107, 255]),
        );
        return image;
    };
    let highest = buckets.iter().copied().max().unwrap_or(1).max(1);

    for step in 0..=4_u32 {
        let y = TOP + plot_height - plot_height * step / 4;
        draw_hline(
            &mut image,
            LEFT,
            WIDTH - RIGHT,
            y,
            Rgba([220, 227, 231, 255]),
        );
        let value = highest * step as usize / 4;
        draw_text(
            &mut image,
            34,
            y.saturating_sub(18),
            &value.to_string(),
            2,
            Rgba([82, 96, 107, 255]),
        );
    }

    let cell_width = plot_width as f64 / buckets.len() as f64;
    for (index, count) in buckets.iter().enumerate() {
        let bar_height =
            ((*count as f64 / highest as f64) * (plot_height - 2) as f64).round() as u32;
        let x = LEFT + (index as f64 * cell_width).round() as u32 + 3;
        let width = cell_width.floor().max(5.0) as u32 - 3;
        fill_rect(
            &mut image,
            x,
            TOP + plot_height - bar_height,
            width,
            bar_height,
            Rgba([34, 157, 185, 255]),
        );
    }

    for (label, value, color) in [
        ("D10", statistics.d10, Rgba([86, 115, 132, 255])),
        ("D50", statistics.d50, Rgba([232, 148, 51, 255])),
        ("D90", statistics.d90, Rgba([191, 79, 62, 255])),
    ] {
        if let Some(value) = value {
            let ratio = ((value - min) / (max - min)).clamp(0.0, 1.0);
            let x = LEFT + (ratio * plot_width as f64).round() as u32;
            draw_vline(&mut image, x, TOP, TOP + plot_height, color);
            let label_width = text_width(label, 2);
            let label_x = x
                .saturating_sub(label_width / 2)
                .clamp(LEFT + 8, WIDTH - RIGHT - label_width - 8);
            fill_rect(
                &mut image,
                label_x.saturating_sub(10),
                TOP + 16,
                label_width + 20,
                54,
                Rgba([255, 255, 255, 255]),
            );
            draw_text(&mut image, label_x, TOP + 20, label, 2, color);
        }
    }

    draw_hline(
        &mut image,
        LEFT,
        WIDTH - RIGHT,
        TOP + plot_height,
        Rgba([76, 90, 99, 255]),
    );
    draw_vline(
        &mut image,
        LEFT,
        TOP,
        TOP + plot_height,
        Rgba([76, 90, 99, 255]),
    );
    draw_text(
        &mut image,
        LEFT,
        TOP + plot_height + 34,
        &format_value(min),
        2,
        Rgba([82, 96, 107, 255]),
    );
    let max_label = format_value(max);
    draw_text(
        &mut image,
        WIDTH - RIGHT - text_width(&max_label, 2),
        TOP + plot_height + 34,
        &max_label,
        2,
        Rgba([82, 96, 107, 255]),
    );
    let axis = format!(
        "Equivalent circular diameter ({})",
        ascii_text(&statistics.diameter_unit)
    );
    draw_text(
        &mut image,
        LEFT + (plot_width.saturating_sub(text_width(&axis, 2))) / 2,
        HEIGHT - 82,
        &axis,
        2,
        Rgba([23, 35, 45, 255]),
    );
    image
}

fn fill_rect(image: &mut RgbaImage, x: u32, y: u32, width: u32, height: u32, color: Rgba<u8>) {
    let right = x.saturating_add(width).min(image.width());
    let bottom = y.saturating_add(height).min(image.height());
    for py in y..bottom {
        for px in x..right {
            image.put_pixel(px, py, color);
        }
    }
}

fn draw_hline(image: &mut RgbaImage, x1: u32, x2: u32, y: u32, color: Rgba<u8>) {
    if y >= image.height() {
        return;
    }
    for x in x1.min(image.width())..x2.min(image.width()) {
        image.put_pixel(x, y, color);
        if y + 1 < image.height() {
            image.put_pixel(x, y + 1, color);
        }
    }
}

fn draw_vline(image: &mut RgbaImage, x: u32, y1: u32, y2: u32, color: Rgba<u8>) {
    if x >= image.width() {
        return;
    }
    for y in y1.min(image.height())..y2.min(image.height()) {
        image.put_pixel(x, y, color);
        if x + 1 < image.width() {
            image.put_pixel(x + 1, y, color);
        }
        if x + 2 < image.width() {
            image.put_pixel(x + 2, y, color);
        }
    }
}

fn draw_text(image: &mut RgbaImage, x: u32, y: u32, text: &str, scale: u32, color: Rgba<u8>) {
    if let Some(font) = report_font() {
        draw_antialiased_text(image, font, x, y, text, scale, color);
        return;
    }

    draw_bitmap_text(image, x, y, text, bitmap_text_scale(scale), color);
}

fn draw_antialiased_text(
    image: &mut RgbaImage,
    font: &FontArc,
    x: u32,
    y: u32,
    text: &str,
    scale: u32,
    color: Rgba<u8>,
) {
    let pixel_scale = PxScale::from(report_text_pixel_size(scale));
    let scaled_font = font.as_scaled(pixel_scale);
    let mut caret = point(x as f32, y as f32 + scaled_font.ascent());
    let mut previous: Option<GlyphId> = None;

    for character in text.chars() {
        let glyph_id = scaled_font.glyph_id(character);
        if let Some(previous_id) = previous {
            caret.x += scaled_font.kern(previous_id, glyph_id);
        }
        let glyph = glyph_id.with_scale_and_position(pixel_scale, caret);
        if let Some(outlined) = font.outline_glyph(glyph) {
            let bounds = outlined.px_bounds();
            outlined.draw(|glyph_x, glyph_y, coverage| {
                let pixel_x = bounds.min.x.floor() as i32 + glyph_x as i32;
                let pixel_y = bounds.min.y.floor() as i32 + glyph_y as i32;
                if pixel_x < 0
                    || pixel_y < 0
                    || pixel_x >= image.width() as i32
                    || pixel_y >= image.height() as i32
                {
                    return;
                }
                blend_pixel(image, pixel_x as u32, pixel_y as u32, color, coverage);
            });
        }
        caret.x += scaled_font.h_advance(glyph_id);
        previous = Some(glyph_id);
    }
}

fn blend_pixel(image: &mut RgbaImage, x: u32, y: u32, color: Rgba<u8>, coverage: f32) {
    let background = *image.get_pixel(x, y);
    let source_alpha = (coverage * (color[3] as f32 / 255.0)).clamp(0.0, 1.0);
    let inverse = 1.0 - source_alpha;
    image.put_pixel(
        x,
        y,
        Rgba([
            (color[0] as f32 * source_alpha + background[0] as f32 * inverse).round() as u8,
            (color[1] as f32 * source_alpha + background[1] as f32 * inverse).round() as u8,
            (color[2] as f32 * source_alpha + background[2] as f32 * inverse).round() as u8,
            255,
        ]),
    );
}

fn draw_bitmap_text(
    image: &mut RgbaImage,
    x: u32,
    y: u32,
    text: &str,
    scale: u32,
    color: Rgba<u8>,
) {
    let mut cursor = x;
    for character in text.chars() {
        if let Some(glyph) = BASIC_FONTS.get(character) {
            for (row, bits) in glyph.iter().enumerate() {
                for column in 0..8_u32 {
                    if bits & (1 << column) == 0 {
                        continue;
                    }
                    fill_rect(
                        image,
                        cursor + column * scale,
                        y + row as u32 * scale,
                        scale,
                        scale,
                        color,
                    );
                }
            }
        }
        cursor = cursor.saturating_add(9 * scale);
    }
}

fn text_width(text: &str, scale: u32) -> u32 {
    let Some(font) = report_font() else {
        return text.chars().count() as u32 * 9 * bitmap_text_scale(scale);
    };
    let scaled_font = font.as_scaled(PxScale::from(report_text_pixel_size(scale)));
    let mut width = 0.0_f32;
    let mut previous: Option<GlyphId> = None;
    for character in text.chars() {
        let glyph_id = scaled_font.glyph_id(character);
        if let Some(previous_id) = previous {
            width += scaled_font.kern(previous_id, glyph_id);
        }
        width += scaled_font.h_advance(glyph_id);
        previous = Some(glyph_id);
    }
    width.ceil().max(0.0) as u32
}

fn report_text_pixel_size(scale: u32) -> f32 {
    match scale {
        0 | 1 => 26.0,
        2 => 42.0,
        _ => 64.0,
    }
}

fn bitmap_text_scale(scale: u32) -> u32 {
    match scale {
        0 | 1 => 3,
        2 => 5,
        _ => 8,
    }
}

fn report_font() -> Option<&'static FontArc> {
    REPORT_FONT
        .get_or_init(|| {
            report_font_candidates().into_iter().find_map(|path| {
                std::fs::read(path)
                    .ok()
                    .and_then(|bytes| FontArc::try_from_vec(bytes).ok())
            })
        })
        .as_ref()
}

fn report_font_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(windows_dir) = std::env::var_os("WINDIR") {
        let fonts = PathBuf::from(windows_dir).join("Fonts");
        candidates.push(fonts.join("segoeui.ttf"));
        candidates.push(fonts.join("arial.ttf"));
        candidates.push(fonts.join("tahoma.ttf"));
    }
    candidates.extend([
        PathBuf::from("/System/Library/Fonts/Supplemental/Arial.ttf"),
        PathBuf::from("/System/Library/Fonts/Supplemental/Helvetica.ttf"),
        PathBuf::from("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        PathBuf::from("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"),
    ]);
    candidates
}

fn ascii_text(value: &str) -> String {
    value
        .replace('µ', "u")
        .replace('μ', "u")
        .chars()
        .map(|character| if character.is_ascii() { character } else { '?' })
        .collect()
}

fn export_docx(path: &Path, report: &PreparedReport, locale: &str) -> Result<()> {
    let strings = ReportStrings::for_locale(locale);
    let target_distribution = distribution_title(&report.config, locale.starts_with("zh"));
    let fonts = RunFonts::new()
        .ascii("Aptos")
        .hi_ansi("Aptos")
        .east_asia("Microsoft YaHei");
    let title_style = Style::new("MorphiqTitle", StyleType::Paragraph)
        .name("Morphiq Title")
        .size(40)
        .bold()
        .color(INK);
    let heading_style = Style::new("MorphiqHeading", StyleType::Paragraph)
        .name("Morphiq Heading")
        .size(25)
        .bold()
        .color(INK);
    let caption_style = Style::new("MorphiqCaption", StyleType::Paragraph)
        .name("Morphiq Caption")
        .size(18)
        .color(MUTED);
    let header = Header::new().add_paragraph(
        Paragraph::new()
            .add_run(Run::new().add_text("MORPHIQ").bold().color(ACCENT).size(18))
            .align(AlignmentType::Right),
    );
    let footer = Footer::new().add_paragraph(
        Paragraph::new()
            .add_run(
                Run::new()
                    .add_text(strings.generated_by)
                    .color(MUTED)
                    .size(16),
            )
            .add_run(Run::new().add_text("  |  ").color(HAIRLINE).size(16))
            .add_page_num(PageNum::new())
            .align(AlignmentType::Center),
    );

    let mut doc = Docx::new()
        .page_size(11906, 16838)
        .page_margin(PageMargin {
            top: 720,
            right: 720,
            bottom: 720,
            left: 720,
            header: 360,
            footer: 360,
            gutter: 0,
        })
        .default_fonts(fonts)
        .default_size(20)
        .add_style(title_style)
        .add_style(heading_style)
        .add_style(caption_style)
        .header(header)
        .footer(footer)
        .add_paragraph(
            Paragraph::new()
                .style("MorphiqTitle")
                .add_run(Run::new().add_text(strings.report_title)),
        )
        .add_paragraph(
            Paragraph::new().add_run(
                Run::new()
                    .add_text(target_distribution)
                    .size(23)
                    .color(ACCENT),
            ),
        )
        .add_paragraph(section_heading(strings.summary))
        .add_table(metadata_table(report, strings))
        .add_paragraph(Paragraph::new())
        .add_table(statistics_table(report, strings));

    if report.statistics.objects < 10 {
        doc = doc.add_paragraph(
            Paragraph::new().add_run(
                Run::new()
                    .add_text(strings.limited_count)
                    .italic()
                    .color("9A5C20"),
            ),
        );
    }

    doc = doc
        .add_paragraph(section_heading(strings.scientific_note))
        .add_paragraph(
            Paragraph::new().add_run(
                Run::new()
                    .add_text(strings.scientific_text)
                    .color(MUTED)
                    .size(18),
            ),
        );

    doc = doc
        .add_paragraph(
            Paragraph::new()
                .page_break_before(true)
                .style("MorphiqHeading")
                .add_run(Run::new().add_text(strings.evidence)),
        )
        .add_table(report_figure_table(
            &report.original_png,
            report.image_width,
            report.image_height,
            strings.original_image,
        ))
        .add_paragraph(Paragraph::new())
        .add_table(report_figure_table(
            &report.overlay_png,
            report.image_width,
            report.image_height,
            strings.annotated_image,
        ))
        .add_paragraph(section_heading(strings.distribution))
        .add_paragraph(image_paragraph(
            &report.chart_png,
            report.chart_width,
            report.chart_height,
            6_300_000,
        ))
        .add_paragraph(section_heading(strings.parameters))
        .add_table(parameters_table(report, strings, locale));

    let file = File::create(path)?;
    doc.build()
        .pack(file)
        .map_err(|error| MorphiqError::Analysis(format!("Word report export failed: {error}")))?;
    Ok(())
}

fn section_heading(text: &str) -> Paragraph {
    Paragraph::new()
        .style("MorphiqHeading")
        .keep_next(true)
        .add_run(Run::new().add_text(text))
}

fn table_borders() -> TableBorders {
    let mut borders = TableBorders::with_empty();
    for position in [
        TableBorderPosition::Top,
        TableBorderPosition::Left,
        TableBorderPosition::Bottom,
        TableBorderPosition::Right,
        TableBorderPosition::InsideH,
        TableBorderPosition::InsideV,
    ] {
        borders = borders.set(TableBorder::new(position).color(HAIRLINE).size(2));
    }
    borders
}

fn cell(text: impl Into<String>, label: bool, width: usize) -> TableCell {
    let mut cell = TableCell::new().width(width, WidthType::Dxa).add_paragraph(
        Paragraph::new().add_run(
            Run::new()
                .add_text(text.into())
                .size(if label { 17 } else { 19 })
                .color(if label { MUTED } else { INK }),
        ),
    );
    if label {
        cell = cell.shading(Shading::new().fill(LIGHT_FILL));
    }
    cell
}

fn metadata_table(report: &PreparedReport, strings: ReportStrings) -> Table {
    let rows = vec![
        TableRow::new(vec![
            cell(strings.source_image, true, 1750),
            cell(&report.info.filename, false, 3450),
            cell(strings.image_size, true, 1750),
            cell(
                format!("{} x {} px", report.info.width, report.info.height),
                false,
                3450,
            ),
        ]),
        TableRow::new(vec![
            cell(strings.image_type, true, 1750),
            cell(
                format!(
                    "{}-bit, {} channel(s), {}",
                    report.info.bit_depth, report.info.channels, report.info.color_model
                ),
                false,
                3450,
            ),
            cell(strings.scale, true, 1750),
            cell(scale_text(&report.config, strings), false, 3450),
        ]),
        TableRow::new(vec![
            cell(strings.roi, true, 1750),
            cell(roi_text(report, strings), false, 3450),
            cell(strings.target, true, 1750),
            cell(
                target_name(&report.config, strings.report_title.contains('图')),
                false,
                3450,
            ),
        ]),
    ];
    Table::new(rows)
        .set_grid(vec![1750, 3450, 1750, 3450])
        .width(10400, WidthType::Dxa)
        .set_borders(table_borders())
}

fn statistics_table(report: &PreparedReport, strings: ReportStrings) -> Table {
    let stats = &report.statistics;
    let unit = &stats.diameter_unit;
    let rows = vec![
        TableRow::new(vec![
            cell(strings.objects, true, 2600),
            cell(stats.objects.to_string(), false, 2600),
            cell(strings.area_fraction, true, 2600),
            cell(format!("{:.3}%", stats.area_fraction_percent), false, 2600),
        ]),
        TableRow::new(vec![
            cell(strings.mean, true, 2600),
            cell(optional_measure(stats.mean, unit), false, 2600),
            cell(strings.median, true, 2600),
            cell(optional_measure(stats.median, unit), false, 2600),
        ]),
        TableRow::new(vec![
            cell(strings.std_dev, true, 2600),
            cell(optional_measure(stats.std_dev, unit), false, 2600),
            cell(strings.d10, true, 2600),
            cell(optional_measure(stats.d10, unit), false, 2600),
        ]),
        TableRow::new(vec![
            cell(strings.d50, true, 2600),
            cell(optional_measure(stats.d50, unit), false, 2600),
            cell(strings.d90, true, 2600),
            cell(optional_measure(stats.d90, unit), false, 2600),
        ]),
    ];
    Table::new(rows)
        .set_grid(vec![2600, 2600, 2600, 2600])
        .width(10400, WidthType::Dxa)
        .set_borders(table_borders())
}

fn report_figure_table(bytes: &[u8], width: u32, height: u32, caption: &str) -> Table {
    let row = TableRow::new(vec![TableCell::new()
        .width(10400, WidthType::Dxa)
        .add_paragraph(image_paragraph(bytes, width, height, DOCX_FIGURE_WIDTH_EMU))
        .add_paragraph(
            Paragraph::new()
                .style("MorphiqCaption")
                .align(AlignmentType::Center)
                .add_run(Run::new().add_text(caption)),
        )]);
    Table::without_borders(vec![row])
        .set_grid(vec![10400])
        .width(10400, WidthType::Dxa)
}

fn image_paragraph(bytes: &[u8], width: u32, height: u32, target_width_emu: u32) -> Paragraph {
    let target_height_emu = ((target_width_emu as u64 * height as u64) / width.max(1) as u64)
        .min(u32::MAX as u64) as u32;
    Paragraph::new()
        .align(AlignmentType::Center)
        .add_run(Run::new().add_image(Pic::new(bytes).size(target_width_emu, target_height_emu)))
}

fn parameters_table(report: &PreparedReport, strings: ReportStrings, locale: &str) -> Table {
    let parameters = parameter_rows(report, strings, locale);
    let rows = parameters
        .into_iter()
        .map(|(label, value)| {
            TableRow::new(vec![cell(label, true, 3000), cell(value, false, 7400)])
        })
        .collect();
    Table::new(rows)
        .set_grid(vec![3000, 7400])
        .width(10400, WidthType::Dxa)
        .set_borders(table_borders())
}

fn export_pdf(path: &Path, report: &PreparedReport, locale: &str) -> Result<()> {
    let strings = ReportStrings::for_locale(locale);
    let html = report_html(report, strings, locale);
    let mut images = BTreeMap::new();
    images.insert(
        "original.png".into(),
        Base64OrRaw::Raw(report.original_png.clone()),
    );
    images.insert(
        "overlay.png".into(),
        Base64OrRaw::Raw(report.overlay_png.clone()),
    );
    images.insert(
        "distribution.png".into(),
        Base64OrRaw::Raw(report.chart_png.clone()),
    );
    let fonts = BTreeMap::new();
    let options = GeneratePdfOptions {
        page_width: Some(210.0),
        page_height: Some(297.0),
        margin_top: Some(13.0),
        margin_right: Some(14.0),
        margin_bottom: Some(14.0),
        margin_left: Some(14.0),
        show_page_numbers: Some(true),
        footer_text: Some(pdf_text(strings.generated_by)),
        ..Default::default()
    };
    let mut warnings = Vec::new();
    let mut pdf = PdfDocument::from_html(&html, &images, &fonts, &options, &mut warnings)
        .map_err(|error| MorphiqError::Analysis(format!("PDF report export failed: {error}")))?;
    if pdf.pages.is_empty() {
        let details = warnings
            .iter()
            .map(|warning| format!("{warning:?}"))
            .take(3)
            .collect::<Vec<_>>()
            .join("; ");
        return Err(MorphiqError::Analysis(format!(
            "PDF report layout failed{}",
            if details.is_empty() {
                ".".into()
            } else {
                format!(": {details}")
            }
        )));
    }
    pdf.metadata.info.document_title = strings.report_title.into();
    pdf.metadata.info.author = "Morphiq".into();
    pdf.metadata.info.subject = distribution_title(&report.config, false);
    let bytes = pdf.save(&PdfSaveOptions::default(), &mut warnings);
    std::fs::write(path, bytes)?;
    Ok(())
}

fn report_html(report: &PreparedReport, strings: ReportStrings, locale: &str) -> String {
    let zh = locale.to_ascii_lowercase().starts_with("zh");
    let target_distribution = distribution_title(&report.config, zh);
    let stats = &report.statistics;
    let unit = &stats.diameter_unit;
    let metadata_rows = vec![
        (
            strings.source_image.to_string(),
            report.info.filename.clone(),
        ),
        (
            strings.image_size.to_string(),
            format!("{} x {} px", report.info.width, report.info.height),
        ),
        (
            strings.image_type.to_string(),
            format!(
                "{}-bit, {} channel(s), {}",
                report.info.bit_depth, report.info.channels, report.info.color_model
            ),
        ),
        (
            strings.scale.to_string(),
            scale_text(&report.config, strings),
        ),
        (strings.roi.to_string(), roi_text(report, strings)),
        (strings.target.to_string(), target_name(&report.config, zh)),
    ];
    let summary_rows = vec![
        (strings.objects.to_string(), stats.objects.to_string()),
        (
            strings.area_fraction.to_string(),
            format!("{:.3}%", stats.area_fraction_percent),
        ),
        (strings.mean.to_string(), optional_measure(stats.mean, unit)),
        (
            strings.median.to_string(),
            optional_measure(stats.median, unit),
        ),
        (
            strings.std_dev.to_string(),
            optional_measure(stats.std_dev, unit),
        ),
        (strings.d10.to_string(), optional_measure(stats.d10, unit)),
        (strings.d50.to_string(), optional_measure(stats.d50, unit)),
        (strings.d90.to_string(), optional_measure(stats.d90, unit)),
    ];
    let parameters = parameter_rows(report, strings, locale);
    let warning = if stats.objects < 10 {
        format!(
            "<p class=\"warning\">{}</p>",
            escape_html(strings.limited_count)
        )
    } else {
        String::new()
    };
    let (figure_width_mm, figure_height_mm) = pdf_figure_dimensions(
        report.image_width,
        report.image_height,
        PDF_FIGURE_MAX_WIDTH_MM,
        PDF_FIGURE_MAX_HEIGHT_MM,
    );
    format!(
        r#"<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8" />
<style>
  * {{ box-sizing: border-box; }}
  body {{ font-family: Arial, "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans", sans-serif; color: #17232d; font-size: 9.4pt; line-height: 1.4; }}
  h1 {{ font-size: 23pt; line-height: 1.08; margin: 3mm 0 1.5mm; }}
  h2 {{ font-size: 13pt; margin: 5mm 0 2mm; padding-bottom: 1.2mm; border-bottom: 0.4mm solid #167fa5; }}
  .subtitle {{ color: #167fa5; font-size: 12pt; margin: 0 0 5mm; }}
  .eyebrow {{ color: #167fa5; font-size: 8pt; font-weight: bold; letter-spacing: 0.08em; margin: 0; }}
  table {{ width: 100%; border-collapse: collapse; margin: 0 0 2mm; }}
  td {{ border: 0.2mm solid #cbd4da; padding: 1.7mm 2mm; vertical-align: top; overflow-wrap: anywhere; }}
  td.label {{ width: 22%; color: #52606b; background: #eaf2f5; font-size: 8.4pt; }}
  td.value {{ width: 28%; }}
  .summary td.label {{ width: 16%; }}
  .summary td.value {{ width: 9%; font-weight: bold; }}
  .params td.label {{ width: 24%; }}
  .params td.value {{ width: 76%; }}
  .warning {{ color: #8f551a; background: #fff4e6; padding: 2mm; border-left: 1mm solid #e89433; }}
  .page-break {{ page-break-before: always; }}
  .figure {{ display: block; width: 100%; margin: 0 0 3mm; text-align: center; page-break-inside: avoid; }}
  .figure img {{ border: 0.2mm solid #cbd4da; }}
  .caption {{ color: #52606b; font-size: 8pt; margin: 1mm 0 0; }}
  .chart {{ display: block; width: 176mm; height: 95mm; }}
  .distribution-start {{ page-break-before: always; }}
  .note {{ color: #52606b; background: #f4f7f8; border-left: 1mm solid #167fa5; padding: 2.5mm 3mm; }}
</style>
</head>
<body>
  <p class="eyebrow">MORPHIQ&#8201;/&#8201;QUANTITATIVE&#8201;IMAGE&#8201;ANALYSIS</p>
  <h1>{report_title}</h1>
  <p class="subtitle">{target_distribution}</p>
  <h2>{summary}</h2>
  <table>{metadata}</table>
  <table class="summary">{summary_table}</table>
  {warning}
  <h2>{scientific_note}</h2>
  <p class="note">{scientific_text}</p>
  <div class="page-break"></div>
  <h2>{evidence}</h2>
  <div class="figure"><img src="original.png" style="width:{figure_width_mm:.2}mm;height:{figure_height_mm:.2}mm" /><p class="caption">{original_caption}</p></div>
  <div class="figure"><img src="overlay.png" style="width:{figure_width_mm:.2}mm;height:{figure_height_mm:.2}mm" /><p class="caption">{overlay_caption}</p></div>
  <h2 class="distribution-start">{distribution}</h2>
  <img class="chart" src="distribution.png" />
  <h2>{parameters_title}</h2>
  <table class="params">{parameters}</table>
</body>
</html>"#,
        lang = if zh { "zh-CN" } else { "en" },
        report_title = escape_html(strings.report_title),
        target_distribution = escape_html(&target_distribution),
        summary = escape_html(strings.summary),
        metadata = html_rows(&metadata_rows, 2),
        summary_table = html_rows(&summary_rows, 4),
        warning = warning,
        evidence = escape_html(strings.evidence),
        original_caption = escape_html(strings.original_image),
        overlay_caption = escape_html(strings.annotated_image),
        distribution = escape_html(strings.distribution),
        parameters_title = escape_html(strings.parameters),
        parameters = html_rows(&parameters, 1),
        scientific_note = escape_html(strings.scientific_note),
        scientific_text = escape_html(strings.scientific_text),
        figure_width_mm = figure_width_mm,
        figure_height_mm = figure_height_mm,
    )
}

fn pdf_figure_dimensions(
    width_px: u32,
    height_px: u32,
    max_width_mm: f64,
    max_height_mm: f64,
) -> (f64, f64) {
    let width = width_px.max(1) as f64;
    let height = height_px.max(1) as f64;
    let scale = (max_width_mm / width).min(max_height_mm / height);
    (width * scale, height * scale)
}

fn html_rows(rows: &[(String, String)], pairs_per_row: usize) -> String {
    let mut html = String::new();
    for chunk in rows.chunks(pairs_per_row) {
        html.push_str("<tr>");
        for (label, value) in chunk {
            html.push_str(&format!(
                "<td class=\"label\">{}</td><td class=\"value\">{}</td>",
                escape_html(label),
                escape_html(value)
            ));
        }
        html.push_str("</tr>");
    }
    html
}

fn escape_html(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
        .replace(' ', "&#8201;")
}

fn pdf_text(value: &str) -> String {
    value.replace(' ', "\u{2009}")
}

fn target_name(config: &AnalysisConfig, zh: bool) -> String {
    match (config.target_type, zh) {
        (AnalysisTarget::Particle, false) => "Particle".into(),
        (AnalysisTarget::Pore, false) => "Pore".into(),
        (AnalysisTarget::DispersedPhase, false) => "Dispersed phase".into(),
        (AnalysisTarget::Agglomerate, false) => "Agglomerate".into(),
        (AnalysisTarget::Custom, _) => config.custom_target_label.trim().to_string(),
        (AnalysisTarget::Particle, true) => "颗粒".into(),
        (AnalysisTarget::Pore, true) => "孔洞".into(),
        (AnalysisTarget::DispersedPhase, true) => "分散相".into(),
        (AnalysisTarget::Agglomerate, true) => "团聚体".into(),
    }
}

fn distribution_title(config: &AnalysisConfig, zh: bool) -> String {
    let target = target_name(config, zh);
    if zh {
        format!("{target}等效圆直径分布")
    } else {
        format!("{target} Size Distribution")
    }
}

fn scale_text(config: &AnalysisConfig, strings: ReportStrings) -> String {
    if !config.calibration.confirmed {
        return strings.unset.into();
    }
    let Some(meters_per_pixel) = config.calibration.meters_per_pixel else {
        return strings.unset.into();
    };
    let unit = config.calibration.display_unit;
    let value = unit
        .meters()
        .map(|meters| meters_per_pixel / meters)
        .unwrap_or(1.0);
    format!("{} {} / px", format_value(value), unit.symbol())
}

fn roi_text(report: &PreparedReport, strings: ReportStrings) -> String {
    match report.config.roi {
        Some(roi) => format!(
            "x={}, y={}, {} x {} px",
            roi.x, roi.y, roi.width, roi.height
        ),
        None => strings.full_image.into(),
    }
}

fn parameter_rows(
    report: &PreparedReport,
    strings: ReportStrings,
    locale: &str,
) -> Vec<(String, String)> {
    let zh = locale.to_ascii_lowercase().starts_with("zh");
    let config = &report.config;
    let unit = &report.statistics.diameter_unit;
    let threshold_method = match (config.threshold_method, zh) {
        (ThresholdMethod::Otsu, _) => "Otsu".to_string(),
        (ThresholdMethod::Adaptive, false) => "Adaptive".to_string(),
        (ThresholdMethod::Adaptive, true) => "自适应".to_string(),
        (ThresholdMethod::LocalContrast, false) => "Local contrast".to_string(),
        (ThresholdMethod::LocalContrast, true) => "局部对比度".to_string(),
        (ThresholdMethod::Manual, false) => "Manual".to_string(),
        (ThresholdMethod::Manual, true) => "手动".to_string(),
    };
    let foreground = match (config.foreground_mode, zh) {
        (ForegroundMode::Dark, false) => "Dark objects",
        (ForegroundMode::Bright, false) => "Bright objects",
        (ForegroundMode::Dark, true) => "暗目标",
        (ForegroundMode::Bright, true) => "亮目标",
    };
    let background = match (config.background_correction, zh) {
        (BackgroundCorrection::Off, false) => "Off",
        (BackgroundCorrection::Light, false) => "Light",
        (BackgroundCorrection::Off, true) => "关闭",
        (BackgroundCorrection::Light, true) => "轻度",
    };
    let cleanup = if config.opening == 0 && config.closing == 0 {
        strings.none.to_string()
    } else if zh {
        format!("开运算 {}；闭运算 {}", config.opening, config.closing)
    } else {
        format!("Opening {}, Closing {}", config.opening, config.closing)
    };
    let mut filters = vec![format!(
        "{}: {}",
        if zh {
            "排除边界目标"
        } else {
            "Exclude border objects"
        },
        if config.exclude_border {
            if zh {
                "是"
            } else {
                "Yes"
            }
        } else if zh {
            "否"
        } else {
            "No"
        }
    )];
    if let Some(value) = config.min_diameter {
        filters.push(format!(
            "{}：{} {unit}",
            if zh { "最小直径" } else { "Min diameter" },
            format_value(value)
        ));
    }
    if let Some(value) = config.max_diameter {
        filters.push(format!(
            "{}：{} {unit}",
            if zh { "最大直径" } else { "Max diameter" },
            format_value(value)
        ));
    }
    if let Some(value) = config.min_circularity {
        filters.push(format!(
            "{}：{}",
            if zh {
                "最小圆度"
            } else {
                "Min circularity"
            },
            format_value(value)
        ));
    }
    if let Some(value) = config.max_aspect_ratio {
        filters.push(format!(
            "{}：{}",
            if zh {
                "最大长宽比"
            } else {
                "Max aspect ratio"
            },
            format_value(value)
        ));
    }
    vec![
        (strings.target.into(), target_name(config, zh)),
        (strings.foreground.into(), foreground.into()),
        (
            strings.threshold.into(),
            if zh {
                format!(
                    "{}；应用强度 {:.1}%",
                    threshold_method,
                    report.applied_threshold * 100.0
                )
            } else {
                format!(
                    "{}; applied intensity {:.1}%",
                    threshold_method,
                    report.applied_threshold * 100.0
                )
            },
        ),
        (strings.smoothing.into(), config.smoothing.to_string()),
        (strings.background.into(), background.into()),
        (strings.cleanup.into(), cleanup),
        (strings.filters.into(), filters.join("; ")),
    ]
}

fn optional_measure(value: Option<f64>, unit: &str) -> String {
    value
        .map(|value| format!("{} {unit}", format_value(value)))
        .unwrap_or_else(|| "—".into())
}

fn format_value(value: f64) -> String {
    let absolute = value.abs();
    if absolute >= 1000.0 {
        format!("{value:.1}")
    } else if absolute >= 100.0 {
        format!("{value:.2}")
    } else if absolute >= 1.0 {
        format!("{value:.3}")
    } else if absolute == 0.0 {
        "0".into()
    } else {
        format!("{value:.4}")
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use image::{Rgba, RgbaImage};
    use tempfile::tempdir;

    use super::{
        encode_png, export_report, histogram, pdf_figure_dimensions, render_histogram_chart,
        report_font, PreparedReport,
    };
    use crate::models::{
        AnalysisConfig, AnalysisTarget, BoundingBox, Calibration, ImageInfo, LengthUnit,
        ObjectMeasurement, ReportFormat, Statistics,
    };

    #[test]
    fn report_histogram_preserves_included_count() {
        let values = [1.0, 1.2, 1.8, 2.0, 3.5, 4.0, 5.0];
        let (_, _, buckets) = histogram(&values).expect("histogram");
        assert_eq!(buckets.iter().sum::<usize>(), values.len());
        assert!((6..=50).contains(&buckets.len()));
    }

    #[test]
    fn report_figure_dimensions_preserve_aspect_ratio_and_limits() {
        let (width, height) = pdf_figure_dimensions(1600, 1000, 176.0, 99.0);
        assert!(width <= 176.0);
        assert!(height <= 99.0);
        assert!((width / height - 1.6).abs() < 1e-9);
    }

    #[test]
    fn report_chart_uses_antialiased_text_when_a_system_font_is_available() {
        let Some(_) = report_font() else {
            return;
        };
        let report = sample_report();
        let image = image::load_from_memory(&report.chart_png)
            .expect("chart PNG")
            .to_rgba8();
        let background = Rgba([247, 249, 250, 255]);
        let ink = Rgba([23, 35, 45, 255]);
        assert!(image
            .enumerate_pixels()
            .filter(|(_, y, _)| (45..125).contains(y))
            .any(|(_, _, pixel)| *pixel != background && *pixel != ink));
    }

    #[test]
    fn exports_openable_word_and_pdf_reports() {
        let report = sample_report();
        let directory = tempdir().expect("temporary report directory");
        let docx_path = directory.path().join("analysis-report.docx");
        let pdf_path = directory.path().join("analysis-report.pdf");

        export_report(&docx_path, &report, ReportFormat::Docx, "zh-CN").expect("Word report");
        export_report(&pdf_path, &report, ReportFormat::Pdf, "zh-CN").expect("PDF report");

        let docx = fs::read(docx_path).expect("Word report bytes");
        let pdf = fs::read(pdf_path).expect("PDF report bytes");
        assert!(docx.starts_with(b"PK"));
        assert!(docx.len() > 10_000);
        assert!(pdf.starts_with(b"%PDF"));
        assert!(pdf.len() > 10_000);
    }

    #[test]
    #[ignore = "writes rendered-report QA fixtures when MORPHIQ_REPORT_QA_DIR is set"]
    fn generate_report_qa_files() {
        let output = std::env::var_os("MORPHIQ_REPORT_QA_DIR")
            .map(std::path::PathBuf::from)
            .expect("set MORPHIQ_REPORT_QA_DIR");
        fs::create_dir_all(&output).expect("QA directory");
        let report = sample_report();
        export_report(
            &output.join("morphiq-analysis-report.docx"),
            &report,
            ReportFormat::Docx,
            "zh-CN",
        )
        .expect("Word QA report");
        export_report(
            &output.join("morphiq-analysis-report.pdf"),
            &report,
            ReportFormat::Pdf,
            "zh-CN",
        )
        .expect("PDF QA report");
    }

    fn sample_report() -> PreparedReport {
        let (mut original, mut overlay) = sample_images();
        let measurements = (0..34)
            .map(|index| {
                let diameter = 0.18 + (index % 11) as f64 * 0.055 + index as f64 * 0.003;
                ObjectMeasurement {
                    id: index + 1,
                    pixel_area: 150 + index as u64 * 7,
                    area: diameter * diameter * std::f64::consts::PI / 4.0,
                    area_unit: "µm²".into(),
                    equivalent_diameter: diameter,
                    diameter_unit: "µm".into(),
                    perimeter: diameter * std::f64::consts::PI,
                    circularity: 0.78 + (index % 8) as f64 * 0.02,
                    bbox: BoundingBox {
                        x: 20 + index * 7,
                        y: 30 + index * 4,
                        width: 18,
                        height: 15,
                    },
                    bbox_width: 0.22,
                    bbox_height: 0.18,
                    aspect_ratio: 1.22,
                    centroid_x: 29.0 + index as f64 * 7.0,
                    centroid_y: 37.0 + index as f64 * 4.0,
                    touches_border: false,
                    excluded: index == 4 || index == 19,
                    exclusion_reason: if index == 4 || index == 19 {
                        Some("manual".into())
                    } else {
                        None
                    },
                }
            })
            .collect::<Vec<_>>();
        let included = measurements
            .iter()
            .filter(|measurement| !measurement.excluded)
            .map(|measurement| measurement.equivalent_diameter)
            .collect::<Vec<_>>();
        let mean = included.iter().sum::<f64>() / included.len() as f64;
        let statistics = Statistics {
            objects: included.len(),
            mean: Some(mean),
            median: Some(0.51),
            std_dev: Some(0.19),
            d10: Some(0.24),
            d50: Some(0.51),
            d90: Some(0.78),
            area_fraction_percent: 12.438,
            diameter_unit: "µm".into(),
            distribution_basis: "number".into(),
        };
        let mut config = AnalysisConfig::default();
        config.target_type = AnalysisTarget::Pore;
        config.min_diameter = Some(0.12);
        config.min_circularity = Some(0.35);
        config.max_aspect_ratio = Some(3.0);
        config.opening = 1;
        config.closing = 1;
        config.calibration = Calibration {
            meters_per_pixel: Some(8.268e-9),
            display_unit: LengthUnit::Nm,
            confirmed: true,
            source: "FEI Scan.PixelWidth".into(),
        };
        let chart = render_histogram_chart(&measurements, &statistics, "Pore Size Distribution");
        let chart_width = chart.width();
        let chart_height = chart.height();
        // Add a compact scale bar to make the QA fixture look like a microscopy image.
        for x in 460..590 {
            for y in 368..372 {
                original.put_pixel(x, y, Rgba([244, 244, 244, 255]));
                overlay.put_pixel(x, y, Rgba([244, 244, 244, 255]));
            }
        }
        PreparedReport {
            info: ImageInfo {
                filename: "SEM_低对比度孔洞示例.tif".into(),
                path: "D:/samples/SEM_低对比度孔洞示例.tif".into(),
                width: 640,
                height: 400,
                bit_depth: 16,
                channels: 1,
                color_model: "grayscale".into(),
                preview_width: 640,
                preview_height: 400,
                suggested_roi: None,
                metadata_calibration: None,
            },
            config,
            applied_threshold: 0.536,
            statistics,
            original_png: encode_png(original).expect("original PNG"),
            overlay_png: encode_png(overlay).expect("overlay PNG"),
            chart_png: encode_png(chart).expect("chart PNG"),
            image_width: 640,
            image_height: 400,
            chart_width,
            chart_height,
        }
    }

    fn sample_images() -> (RgbaImage, RgbaImage) {
        let mut original = RgbaImage::new(640, 400);
        for y in 0..400 {
            for x in 0..640 {
                let texture = (((x as f64 * 0.035).sin() + (y as f64 * 0.051).cos()) * 13.0) as i16;
                let base = (151_i16 + texture).clamp(92, 210) as u8;
                original.put_pixel(x, y, Rgba([base, base, base, 255]));
            }
        }
        let centers = [
            (94_i32, 82_i32, 27_i32),
            (176, 126, 35),
            (284, 78, 23),
            (384, 154, 41),
            (506, 92, 30),
            (112, 252, 46),
            (252, 270, 31),
            (430, 282, 52),
            (548, 248, 25),
        ];
        for (cx, cy, radius) in centers {
            for y in (cy - radius).max(0)..(cy + radius).min(400) {
                for x in (cx - radius).max(0)..(cx + radius).min(640) {
                    let distance = ((x - cx).pow(2) + (y - cy).pow(2)) as f64;
                    if distance <= (radius * radius) as f64 {
                        let edge = (distance.sqrt() / radius as f64).clamp(0.0, 1.0);
                        let value = (55.0 + edge * 38.0) as u8;
                        original.put_pixel(x as u32, y as u32, Rgba([value, value, value, 255]));
                    }
                }
            }
        }
        let mut overlay = original.clone();
        for (index, (cx, cy, radius)) in centers.into_iter().enumerate() {
            let color = if index == 4 {
                Rgba([216, 87, 77, 255])
            } else {
                Rgba([97, 212, 228, 255])
            };
            for degree in 0..360 {
                let angle = degree as f64 * std::f64::consts::PI / 180.0;
                let x = cx + (radius as f64 * angle.cos()).round() as i32;
                let y = cy + (radius as f64 * angle.sin()).round() as i32;
                for offset_y in -1..=1 {
                    for offset_x in -1..=1 {
                        let pixel_x = x + offset_x;
                        let pixel_y = y + offset_y;
                        if (0..640).contains(&pixel_x) && (0..400).contains(&pixel_y) {
                            overlay.put_pixel(pixel_x as u32, pixel_y as u32, color);
                        }
                    }
                }
            }
        }
        (original, overlay)
    }
}
