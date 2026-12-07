use base64::{engine::general_purpose::STANDARD, Engine as _};
use crc32fast::hash as crc32;
use flate2::{write::DeflateEncoder, Compression};
use rayon::prelude::*;
use sha2::{Digest, Sha256};
use std::env;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::process;

const ZIP_UTF8_FLAG: u16 = 1 << 11;
const ZIP_DOS_DATE: u16 = 0x0021; // 1980-01-01

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        eprintln!("usage: thalia-native <zip|mod-digest> ...");
        process::exit(1);
    }
    let result = match args[1].as_str() {
        "zip" => cmd_zip(&args[2..]),
        "mod-digest" => cmd_mod_digest(&args[2..]),
        other => Err(format!("unknown subcommand: {other}")),
    };
    if let Err(err) = result {
        eprintln!("thalia-native error: {err}");
        process::exit(1);
    }
}

struct ZipEntry {
    zip_path: String,
    crc: u32,
    uncompressed_size: u32,
    compressed: Vec<u8>,
}

fn collect_files(root: &Path, dir: &Path, out: &mut Vec<PathBuf>) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("read_dir {}: {e}", dir.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| format!("dir entry: {e}"))?;
        let path = entry.path();
        if path.is_dir() {
            collect_files(root, &path, out)?;
        } else if path.is_file() {
            out.push(path);
        }
    }
    Ok(())
}

fn cmd_zip(args: &[String]) -> Result<(), String> {
    if args.len() != 4 {
        return Err("usage: thalia-native zip <source_dir> <output_zip> <folder_name> <html_name>".into());
    }
    let source_dir = Path::new(&args[0]);
    let output_zip = Path::new(&args[1]);
    let folder_name = &args[2];
    let html_name = &args[3];

    let mut files = Vec::new();
    collect_files(source_dir, source_dir, &mut files)?;
    files.sort();

    let entries: Vec<ZipEntry> = files
        .par_iter()
        .map(|path| -> Result<ZipEntry, String> {
            let rel = path
                .strip_prefix(source_dir)
                .map_err(|e| format!("strip_prefix: {e}"))?
                .to_string_lossy()
                .replace('\\', "/");
            let path_in_zip = if rel == "index.html" {
                html_name.as_str()
            } else {
                rel.as_str()
            };
            let zip_path = format!("{folder_name}/{path_in_zip}");
            let data = fs::read(path).map_err(|e| format!("read {}: {e}", path.display()))?;
            let crc = crc32(&data);
            let uncompressed_size = u32::try_from(data.len()).map_err(|_| format!("file too large: {zip_path}"))?;
            let mut encoder = DeflateEncoder::new(Vec::new(), Compression::new(6));
            encoder.write_all(&data).map_err(|e| format!("deflate {zip_path}: {e}"))?;
            let compressed = encoder.finish().map_err(|e| format!("finish deflate {zip_path}: {e}"))?;
            Ok(ZipEntry {
                zip_path,
                crc,
                uncompressed_size,
                compressed,
            })
        })
        .collect::<Result<Vec<_>, _>>()?;

    if let Some(parent) = output_zip.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create_dir_all: {e}"))?;
    }
    let file = File::create(output_zip).map_err(|e| format!("create {}: {e}", output_zip.display()))?;
    let mut writer = BufWriter::with_capacity(1024 * 1024, file);

    let mut central_dir = Vec::with_capacity(entries.len() * 64);
    let mut offset: u32 = 0;

    for entry in &entries {
        let name_bytes = entry.zip_path.as_bytes();
        let name_len = u16::try_from(name_bytes.len()).map_err(|_| "zip path too long".to_string())?;
        let comp_size = u32::try_from(entry.compressed.len()).map_err(|_| "compressed entry too large".to_string())?;

        // Local file header (30 bytes)
        writer.write_all(&0x0403_4b50u32.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&20u16.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&ZIP_UTF8_FLAG.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&8u16.to_le_bytes()).map_err(|e| e.to_string())?; // Deflate
        writer.write_all(&0u16.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&ZIP_DOS_DATE.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&entry.crc.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&comp_size.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&entry.uncompressed_size.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&name_len.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(&0u16.to_le_bytes()).map_err(|e| e.to_string())?;
        writer.write_all(name_bytes).map_err(|e| e.to_string())?;
        writer.write_all(&entry.compressed).map_err(|e| e.to_string())?;

        // Central directory header (46 bytes)
        central_dir.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central_dir.extend_from_slice(&20u16.to_le_bytes());
        central_dir.extend_from_slice(&20u16.to_le_bytes());
        central_dir.extend_from_slice(&ZIP_UTF8_FLAG.to_le_bytes());
        central_dir.extend_from_slice(&8u16.to_le_bytes());
        central_dir.extend_from_slice(&0u16.to_le_bytes());
        central_dir.extend_from_slice(&ZIP_DOS_DATE.to_le_bytes());
        central_dir.extend_from_slice(&entry.crc.to_le_bytes());
        central_dir.extend_from_slice(&comp_size.to_le_bytes());
        central_dir.extend_from_slice(&entry.uncompressed_size.to_le_bytes());
        central_dir.extend_from_slice(&name_len.to_le_bytes());
        central_dir.extend_from_slice(&0u16.to_le_bytes());
        central_dir.extend_from_slice(&0u16.to_le_bytes());
        central_dir.extend_from_slice(&0u16.to_le_bytes());
        central_dir.extend_from_slice(&0u16.to_le_bytes());
        central_dir.extend_from_slice(&0u32.to_le_bytes());
        central_dir.extend_from_slice(&offset.to_le_bytes());
        central_dir.extend_from_slice(name_bytes);

        offset = offset
            .checked_add(30 + u32::from(name_len) + comp_size)
            .ok_or_else(|| "ZIP exceeds 4 GiB".to_string())?;
    }

    let cd_size = u32::try_from(central_dir.len()).map_err(|_| "central dir too large".to_string())?;
    let count = u16::try_from(entries.len()).map_err(|_| "too many entries".to_string())?;

    writer.write_all(&central_dir).map_err(|e| e.to_string())?;
    // End of central directory (22 bytes)
    writer.write_all(&0x0605_4b50u32.to_le_bytes()).map_err(|e| e.to_string())?;
    writer.write_all(&0u16.to_le_bytes()).map_err(|e| e.to_string())?;
    writer.write_all(&0u16.to_le_bytes()).map_err(|e| e.to_string())?;
    writer.write_all(&count.to_le_bytes()).map_err(|e| e.to_string())?;
    writer.write_all(&count.to_le_bytes()).map_err(|e| e.to_string())?;
    writer.write_all(&cd_size.to_le_bytes()).map_err(|e| e.to_string())?;
    writer.write_all(&offset.to_le_bytes()).map_err(|e| e.to_string())?;
    writer.write_all(&0u16.to_le_bytes()).map_err(|e| e.to_string())?;
    writer.flush().map_err(|e| e.to_string())?;
    Ok(())
}

fn cmd_mod_digest(args: &[String]) -> Result<(), String> {
    if args.is_empty() {
        return Err("usage: thalia-native mod-digest <file1> [file2...]".into());
    }
    let results: Vec<(String, String)> = args
        .par_iter()
        .map(|path| -> Result<(String, String), String> {
            let data = fs::read(path).map_err(|e| format!("read {path}: {e}"))?;
            let hash = format!("{:x}", Sha256::digest(&data));
            let b64 = STANDARD.encode(&data);
            Ok((hash, b64))
        })
        .collect::<Result<Vec<_>, _>>()?;

    let mut out = BufWriter::new(std::io::stdout());
    for (hash, b64) in results {
        writeln!(out, "{hash}\t{b64}").map_err(|e| e.to_string())?;
    }
    out.flush().map_err(|e| e.to_string())?;
    Ok(())
}
