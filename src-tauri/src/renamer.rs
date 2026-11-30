use image::{DynamicImage, ImageDecoder};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::io::{self, Cursor};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager};

const THUMBNAIL_SIZE: u32 = 96;
const THUMBNAIL_CACHE_ENTRIES: usize = 128;
const THUMBNAIL_CACHE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Clone, Eq, Hash, PartialEq)]
struct ThumbnailKey {
    path: PathBuf,
    size: u64,
    modified: Option<SystemTime>,
}

#[derive(Default)]
struct ThumbnailStore {
    entries: HashMap<ThumbnailKey, Vec<u8>>,
    order: VecDeque<ThumbnailKey>,
    bytes: usize,
}

impl ThumbnailStore {
    fn get(&mut self, key: &ThumbnailKey) -> Option<Vec<u8>> {
        let data = self.entries.get(key)?.clone();
        if let Some(index) = self.order.iter().position(|stored| stored == key) {
            self.order.remove(index);
        }
        self.order.push_back(key.clone());
        Some(data)
    }

    fn insert(&mut self, key: ThumbnailKey, data: Vec<u8>) {
        if data.len() > THUMBNAIL_CACHE_BYTES {
            return;
        }
        while let Some(index) = self.order.iter().position(|stored| stored.path == key.path) {
            if let Some(stale) = self.order.remove(index) {
                if let Some(old_data) = self.entries.remove(&stale) {
                    self.bytes -= old_data.len();
                }
            }
        }
        self.bytes += data.len();
        self.entries.insert(key.clone(), data);
        self.order.push_back(key);
        while self.order.len() > THUMBNAIL_CACHE_ENTRIES || self.bytes > THUMBNAIL_CACHE_BYTES {
            if let Some(oldest) = self.order.pop_front() {
                if let Some(old_data) = self.entries.remove(&oldest) {
                    self.bytes -= old_data.len();
                }
            }
        }
    }
}

#[derive(Default)]
pub struct ThumbnailCache {
    store: Mutex<ThumbnailStore>,
    generation: Mutex<()>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    name: String,
    size: u64,
    modified_ms: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    source_dir: String,
    suggested_output_parent: String,
    suggested_output_name: String,
    files: Vec<FileEntry>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowOverride {
    file_name: String,
    folio: Option<u64>,
    date: Option<String>,
    #[serde(default)]
    keep_sequence: bool,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchRequest {
    source_dir: String,
    output_parent: String,
    output_name: String,
    descending: bool,
    template: String,
    start_folio: u64,
    default_date: String,
    files: Vec<FileEntry>,
    overrides: Vec<RowOverride>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanRow {
    source_name: String,
    target_name: String,
    folio: u64,
    date: String,
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanResponse {
    rows: Vec<PlanRow>,
    output_dir: String,
    errors: Vec<String>,
    can_copy: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyResult {
    output_dir: String,
    count: usize,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CopyProgress {
    operation_id: String,
    completed: usize,
    total: usize,
}

fn canonical_directory(path: &str) -> Result<PathBuf, String> {
    let directory =
        fs::canonicalize(path).map_err(|error| format!("No se puede abrir la carpeta: {error}"))?;
    if !directory.is_dir() {
        return Err("La ruta seleccionada no es una carpeta.".into());
    }
    Ok(directory)
}

fn image_extension(name: &str) -> Option<&str> {
    let (_, extension) = name.rsplit_once('.')?;
    if ["jpg", "jpeg", "png", "webp"]
        .iter()
        .any(|allowed| extension.eq_ignore_ascii_case(allowed))
    {
        Some(extension)
    } else {
        None
    }
}

fn modified_ms(metadata: &fs::Metadata) -> u64 {
    metadata
        .modified()
        .ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|value| value.as_millis().min(u64::MAX as u128) as u64)
        .unwrap_or(0)
}

fn natural_cmp(left: &str, right: &str) -> Ordering {
    let a = left.as_bytes();
    let b = right.as_bytes();
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        if a[i].is_ascii_digit() && b[j].is_ascii_digit() {
            let (start_i, start_j) = (i, j);
            while i < a.len() && a[i].is_ascii_digit() {
                i += 1;
            }
            while j < b.len() && b[j].is_ascii_digit() {
                j += 1;
            }
            let number_a = &a[start_i..i];
            let number_b = &b[start_j..j];
            let trimmed_a = number_a
                .iter()
                .position(|digit| *digit != b'0')
                .unwrap_or(number_a.len() - 1);
            let trimmed_b = number_b
                .iter()
                .position(|digit| *digit != b'0')
                .unwrap_or(number_b.len() - 1);
            let number_a = &number_a[trimmed_a..];
            let number_b = &number_b[trimmed_b..];
            let order = number_a
                .len()
                .cmp(&number_b.len())
                .then_with(|| number_a.cmp(number_b));
            if order != Ordering::Equal {
                return order;
            }
        } else {
            let order = a[i].to_ascii_lowercase().cmp(&b[j].to_ascii_lowercase());
            if order != Ordering::Equal {
                return order;
            }
            i += 1;
            j += 1;
        }
    }
    a.len().cmp(&b.len()).then_with(|| left.cmp(right))
}

fn list_images(directory: &Path, descending: bool) -> Result<Vec<FileEntry>, String> {
    let mut files = Vec::new();
    for item in
        fs::read_dir(directory).map_err(|error| format!("No se puede leer la carpeta: {error}"))?
    {
        let item = item.map_err(|error| format!("No se puede leer una entrada: {error}"))?;
        if !item
            .file_type()
            .map_err(|error| error.to_string())?
            .is_file()
        {
            continue;
        }
        let Some(name) = item.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if image_extension(&name).is_none() {
            continue;
        }
        let metadata = item
            .metadata()
            .map_err(|error| format!("No se puede leer {name}: {error}"))?;
        files.push(FileEntry {
            name,
            size: metadata.len(),
            modified_ms: modified_ms(&metadata),
        });
    }
    files.sort_by(|left, right| {
        let order = natural_cmp(&left.name, &right.name);
        if descending {
            order.reverse()
        } else {
            order
        }
    });
    Ok(files)
}

#[tauri::command]
pub fn scan_folder(
    app: AppHandle,
    source_dir: String,
    descending: bool,
) -> Result<ScanResult, String> {
    let source = canonical_directory(&source_dir)?;
    let parent = source.parent().unwrap_or(&source);
    let files = list_images(&source, descending)?;
    let cache = app.state::<ThumbnailCache>();
    let _generation = cache
        .generation
        .lock()
        .map_err(|_| "No se pudo actualizar la caché de miniaturas.".to_string())?;
    *cache
        .store
        .lock()
        .map_err(|_| "No se pudo actualizar la caché de miniaturas.".to_string())? =
        ThumbnailStore::default();
    Ok(ScanResult {
        source_dir: source.to_string_lossy().into_owned(),
        suggested_output_parent: parent.to_string_lossy().into_owned(),
        suggested_output_name: default_output_name(&source),
        files,
    })
}

fn formatted_date(value: &str) -> Result<String, String> {
    let parts: Vec<&str> = value.split('-').collect();
    if parts.len() != 3 || parts[0].len() != 4 || parts[1].len() != 2 || parts[2].len() != 2 {
        return Err("La fecha debe tener el formato AAAA-MM-DD.".into());
    }
    let year = parts[0].parse::<u32>().map_err(|_| "Año inválido.")?;
    let month = parts[1].parse::<u32>().map_err(|_| "Mes inválido.")?;
    let day = parts[2].parse::<u32>().map_err(|_| "Día inválido.")?;
    if year == 0 || !(1..=12).contains(&month) {
        return Err("La fecha no existe.".into());
    }
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    if day == 0 || day > days {
        return Err("La fecha no existe.".into());
    }
    Ok(format!("{day:02}{month:02}{year:04}"))
}

fn validate_name(name: &str) -> Option<String> {
    if name.is_empty() || name.ends_with(' ') || name.ends_with('.') {
        return Some("El nombre está vacío o termina en espacio o punto.".into());
    }
    if name
        .chars()
        .any(|character| character.is_control() || "<>:\"/\\|?*".contains(character))
    {
        return Some("El nombre contiene caracteres no permitidos por Windows.".into());
    }
    if name.encode_utf16().count() > 255 {
        return Some("El nombre supera el límite de 255 caracteres.".into());
    }
    let base = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    if ["CON", "PRN", "AUX", "NUL"].contains(&base.as_str())
        || (base.len() == 4
            && (base.starts_with("COM") || base.starts_with("LPT"))
            && matches!(base.as_bytes()[3], b'1'..=b'9'))
    {
        return Some("El nombre está reservado por Windows.".into());
    }
    None
}

fn default_output_name(source: &Path) -> String {
    let source_name = source
        .file_name()
        .and_then(|part| part.to_str())
        .unwrap_or("imagenes");
    format!("{source_name}_renombrados")
}

fn output_directory(output_parent: &Path, base: &str) -> Result<PathBuf, String> {
    if let Some(error) = validate_name(base) {
        return Err(format!("Nombre de carpeta de salida: {error}"));
    }
    for index in 1..=9999 {
        let name = if index == 1 {
            base.to_owned()
        } else {
            format!("{base}-{index}")
        };
        if let Some(error) = validate_name(&name) {
            return Err(format!("Nombre de carpeta de salida: {error}"));
        }
        let candidate = output_parent.join(name);
        if !candidate.exists() {
            return Ok(candidate);
        }
    }
    Err("No se pudo encontrar un nombre libre para la carpeta de salida.".into())
}

fn validate_selected_files(request: &BatchRequest) -> Result<(), String> {
    let source = canonical_directory(&request.source_dir)?;
    let actual_files = list_images(&source, request.descending)?;
    let selected_names: HashSet<&str> = request
        .files
        .iter()
        .map(|file| file.name.as_str())
        .collect();
    let selected_files: Vec<FileEntry> = actual_files
        .iter()
        .filter(|file| selected_names.contains(file.name.as_str()))
        .cloned()
        .collect();
    if selected_names.len() != request.files.len() || selected_files != request.files {
        return Err(
            "La carpeta cambió desde que se cargó. Vuelve a cargar el lote antes de copiar.".into(),
        );
    }
    Ok(())
}

fn build_plan(request: &BatchRequest) -> Result<PlanResponse, String> {
    let output_parent = canonical_directory(&request.output_parent)?;
    let selected_names: HashSet<&str> = request
        .files
        .iter()
        .map(|file| file.name.as_str())
        .collect();
    if selected_names.len() != request.files.len() {
        return Err("El lote contiene archivos repetidos. Actualiza la carpeta.".into());
    }
    let output_dir = output_directory(&output_parent, &request.output_name)?;
    let mut errors = Vec::new();
    if request.files.is_empty() {
        errors.push("Selecciona al menos una imagen para copiar.".into());
    }
    let remainder = request
        .template
        .replace("{folio}", "")
        .replace("{fecha}", "");
    if request.template.matches("{folio}").count() != 1
        || request.template.matches("{fecha}").count() != 1
        || remainder
            .chars()
            .any(|character| character == '{' || character == '}')
    {
        errors.push(
            "La plantilla debe contener una vez {folio} y una vez {fecha}, sin otras llaves."
                .into(),
        );
    }
    if request.start_folio == 0 {
        errors.push("El folio inicial debe ser mayor que cero.".into());
    }
    let default_date = match formatted_date(&request.default_date) {
        Ok(date) => date,
        Err(error) => {
            errors.push(format!("Fecha general: {error}"));
            String::new()
        }
    };

    let file_names = selected_names;
    let mut overrides = HashMap::new();
    for override_row in &request.overrides {
        if !file_names.contains(override_row.file_name.as_str()) {
            errors.push(format!(
                "La corrección de {} ya no pertenece al lote.",
                override_row.file_name
            ));
        } else if overrides
            .insert(override_row.file_name.as_str(), override_row)
            .is_some()
        {
            errors.push(format!(
                "Hay dos correcciones para {}.",
                override_row.file_name
            ));
        }
    }

    let mut rows = Vec::with_capacity(request.files.len());
    let mut target_names = HashSet::new();
    let mut next_folio = request.start_folio;
    for file in &request.files {
        let override_row = overrides.get(file.name.as_str()).copied();
        let folio = override_row.and_then(|row| row.folio).unwrap_or(next_folio);
        let keep_sequence =
            override_row.is_some_and(|row| row.keep_sequence && row.folio.is_some());
        let date_input = override_row.and_then(|row| row.date.as_deref());
        let mut row_errors: Vec<String> = Vec::new();
        if folio == 0 {
            row_errors.push("El folio debe ser mayor que cero.".into());
        }
        let date = match date_input {
            Some(value) => match formatted_date(value) {
                Ok(date) => date,
                Err(_) => {
                    row_errors.push("La fecha de esta fila no existe.".into());
                    String::new()
                }
            },
            None => default_date.clone(),
        };
        let extension = image_extension(&file.name).unwrap_or("");
        let target_name = format!(
            "{}.{}",
            request
                .template
                .replace("{folio}", &folio.to_string())
                .replace("{fecha}", &date),
            extension
        );
        if let Some(error) = validate_name(&target_name) {
            row_errors.push(error);
        }
        if !target_names.insert(target_name.to_lowercase()) {
            row_errors.push("El nombre propuesto está repetido.".into());
        }
        let error = if row_errors.is_empty() {
            None
        } else {
            Some(row_errors.join(" "))
        };
        rows.push(PlanRow {
            source_name: file.name.clone(),
            target_name,
            folio,
            date,
            error,
        });
        let sequence_folio = if keep_sequence { next_folio } else { folio };
        next_folio = match sequence_folio.checked_add(1) {
            Some(value) => value,
            None => {
                errors.push("El folio supera el máximo permitido.".into());
                sequence_folio
            }
        };
    }
    let can_copy = errors.is_empty() && rows.iter().all(|row| row.error.is_none());
    Ok(PlanResponse {
        rows,
        output_dir: output_dir.to_string_lossy().into_owned(),
        errors,
        can_copy,
    })
}

#[tauri::command]
pub fn preview_batch(request: BatchRequest) -> Result<PlanResponse, String> {
    build_plan(&request)
}

fn checked_image_path(source_dir: &str, file_name: &str) -> Result<PathBuf, String> {
    if Path::new(file_name)
        .file_name()
        .and_then(|part| part.to_str())
        != Some(file_name)
        || image_extension(file_name).is_none()
    {
        return Err("El nombre del archivo no es válido.".into());
    }
    let source = canonical_directory(source_dir)?;
    let path = source.join(file_name);
    let resolved = fs::canonicalize(&path)
        .map_err(|error| format!("No se puede abrir {file_name}: {error}"))?;
    if resolved.parent() != Some(source.as_path()) || !resolved.is_file() {
        return Err("El archivo ya no está dentro de la carpeta seleccionada.".into());
    }
    Ok(resolved)
}

#[tauri::command]
pub async fn read_image(source_dir: String, file_name: String) -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = checked_image_path(&source_dir, &file_name)?;
        let data =
            fs::read(path).map_err(|error| format!("No se puede mostrar {file_name}: {error}"))?;
        Ok(Response::new(data))
    })
    .await
    .map_err(|error| format!("No se pudo procesar la imagen: {error}"))?
}

#[tauri::command]
pub async fn read_thumbnail(
    app: AppHandle,
    source_dir: String,
    file_name: String,
) -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cache = app.state::<ThumbnailCache>();
        generate_thumbnail(&cache, &source_dir, &file_name)
    })
    .await
    .map_err(|error| format!("No se pudo procesar la miniatura: {error}"))?
}

fn generate_thumbnail(
    cache: &ThumbnailCache,
    source_dir: &str,
    file_name: &str,
) -> Result<Response, String> {
    let path = checked_image_path(&source_dir, &file_name)?;
    let metadata =
        fs::metadata(&path).map_err(|error| format!("No se puede leer {file_name}: {error}"))?;
    let key = ThumbnailKey {
        path: path.clone(),
        size: metadata.len(),
        modified: metadata.modified().ok(),
    };
    if let Some(data) = cache
        .store
        .lock()
        .map_err(|_| "No se pudo consultar la caché de miniaturas.".to_string())?
        .get(&key)
    {
        return Ok(Response::new(data));
    }
    let _generation = cache
        .generation
        .lock()
        .map_err(|_| "No se pudo generar la miniatura.".to_string())?;
    if let Some(data) = cache
        .store
        .lock()
        .map_err(|_| "No se pudo consultar la caché de miniaturas.".to_string())?
        .get(&key)
    {
        return Ok(Response::new(data));
    }

    let mut decoder = image::ImageReader::open(&path)
        .and_then(|reader| reader.with_guessed_format())
        .map_err(|error| format!("No se puede abrir {file_name}: {error}"))?
        .into_decoder()
        .map_err(|error| format!("No se puede generar la miniatura de {file_name}: {error}"))?;
    let orientation = decoder
        .orientation()
        .map_err(|error| format!("No se puede orientar {file_name}: {error}"))?;
    let mut image = DynamicImage::from_decoder(decoder)
        .map_err(|error| format!("No se puede generar la miniatura de {file_name}: {error}"))?;
    image.apply_orientation(orientation);
    let thumbnail = image.thumbnail(THUMBNAIL_SIZE, THUMBNAIL_SIZE);
    let mut output = Cursor::new(Vec::new());
    thumbnail
        .write_to(&mut output, image::ImageFormat::Png)
        .map_err(|error| format!("No se puede guardar la miniatura de {file_name}: {error}"))?;
    let data = output.into_inner();

    let current =
        fs::metadata(&path).map_err(|error| format!("No se puede leer {file_name}: {error}"))?;
    if current.len() != key.size || current.modified().ok() != key.modified {
        return Err(format!(
            "{file_name} cambió mientras se generaba la miniatura."
        ));
    }
    cache
        .store
        .lock()
        .map_err(|_| "No se pudo guardar la miniatura en caché.".to_string())?
        .insert(key, data.clone());
    Ok(Response::new(data))
}

fn current_entry(path: &Path, name: &str) -> Result<FileEntry, String> {
    let metadata =
        fs::metadata(path).map_err(|error| format!("No se puede leer {name}: {error}"))?;
    Ok(FileEntry {
        name: name.to_owned(),
        size: metadata.len(),
        modified_ms: modified_ms(&metadata),
    })
}

fn staging_directory(parent: &Path) -> Result<PathBuf, String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    for attempt in 0..100 {
        let path = parent.join(format!(
            ".renamer_tmp_{}_{}_{}",
            std::process::id(),
            now,
            attempt
        ));
        match fs::create_dir(&path) {
            Ok(()) => return Ok(path),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("No se puede crear la carpeta temporal: {error}")),
        }
    }
    Err("No se pudo crear una carpeta temporal libre.".into())
}

#[tauri::command]
pub fn find_temporary_folders(output_parent: String) -> Result<Vec<String>, String> {
    let parent = canonical_directory(&output_parent)?;
    let mut folders = Vec::new();
    let entries = fs::read_dir(&parent)
        .map_err(|error| format!("No se puede revisar la ubicación de salida: {error}"))?;
    for entry in entries {
        let entry = entry.map_err(|error| format!("No se puede leer una entrada: {error}"))?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        let Some(suffix) = name.strip_prefix(".renamer_tmp_") else {
            continue;
        };
        let parts: Vec<&str> = suffix.split('_').collect();
        if parts.len() != 3
            || parts
                .iter()
                .any(|part| part.is_empty() || !part.bytes().all(|byte| byte.is_ascii_digit()))
        {
            continue;
        }
        if entry
            .file_type()
            .map_err(|error| format!("No se puede revisar {name}: {error}"))?
            .is_dir()
        {
            folders.push(name.to_owned());
        }
    }
    folders.sort();
    Ok(folders)
}

#[tauri::command]
pub fn copy_batch(
    app: AppHandle,
    request: BatchRequest,
    expected_output_dir: String,
    expected_targets: Vec<String>,
    operation_id: String,
) -> Result<CopyResult, String> {
    validate_selected_files(&request)?;
    let plan = build_plan(&request)?;
    if !plan.can_copy {
        return Err("Corrige los errores de la vista previa antes de copiar.".into());
    }
    if plan.output_dir != expected_output_dir
        || plan
            .rows
            .iter()
            .map(|row| &row.target_name)
            .collect::<Vec<_>>()
            != expected_targets.iter().collect::<Vec<_>>()
    {
        return Err("La propuesta cambió. Revisa nuevamente los nombres antes de copiar.".into());
    }
    let source = canonical_directory(&request.source_dir)?;
    let output = PathBuf::from(&plan.output_dir);
    let parent = canonical_directory(&request.output_parent)?;
    if output.exists() {
        return Err("La carpeta de salida ya existe. Actualiza la vista previa.".into());
    }
    let staging = staging_directory(&parent)?;
    let operation = (|| -> Result<(), String> {
        for (index, (file, row)) in request.files.iter().zip(&plan.rows).enumerate() {
            let path = checked_image_path(source.to_string_lossy().as_ref(), &file.name)?;
            if current_entry(&path, &file.name)? != *file {
                return Err(format!(
                    "{} cambió mientras se preparaba la copia.",
                    file.name
                ));
            }
            let mut input = fs::File::open(&path)
                .map_err(|error| format!("No se pudo abrir {}: {error}", file.name))?;
            let mut output_file = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(staging.join(&row.target_name))
                .map_err(|error| format!("No se pudo crear {}: {error}", row.target_name))?;
            io::copy(&mut input, &mut output_file)
                .map_err(|error| format!("No se pudo copiar {}: {error}", file.name))?;
            if current_entry(&path, &file.name)? != *file {
                return Err(format!("{} cambió durante la copia.", file.name));
            }
            let _ = app.emit(
                "copy-progress",
                CopyProgress {
                    operation_id: operation_id.clone(),
                    completed: index + 1,
                    total: plan.rows.len(),
                },
            );
        }
        fs::rename(&staging, &output)
            .map_err(|error| format!("No se pudo finalizar la carpeta de salida: {error}"))?;
        Ok(())
    })();
    if let Err(error) = operation {
        let cleanup = fs::remove_dir_all(&staging);
        return match cleanup {
            Ok(()) => Err(error),
            Err(cleanup_error) => Err(format!(
                "{error} También falló la limpieza de la carpeta temporal {}: {cleanup_error}",
                staging.display()
            )),
        };
    }
    Ok(CopyResult {
        output_dir: plan.output_dir,
        count: plan.rows.len(),
    })
}

#[tauri::command]
pub fn open_output_folder(output_dir: String) -> Result<(), String> {
    let directory = canonical_directory(&output_dir)?;
    let canonical = directory.to_string_lossy();
    let explorer_path = if let Some(unc) = canonical.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{unc}")
    } else if let Some(local) = canonical.strip_prefix(r"\\?\") {
        local.to_owned()
    } else {
        canonical.into_owned()
    };
    std::process::Command::new("explorer.exe")
        .arg(explorer_path)
        .spawn()
        .map_err(|error| format!("No se pudo abrir la carpeta de salida: {error}"))?;
    Ok(())
}
