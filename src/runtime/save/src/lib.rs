use base64::{engine::general_purpose::STANDARD, Engine};
use std::cell::RefCell;

#[derive(Default)]
struct Buffers {
    input: Vec<u16>,
    bytes: Vec<u8>,
    output: String,
}

thread_local! {
    static BUFFERS: RefCell<Buffers> = RefCell::new(Buffers::default());
}

#[no_mangle]
pub extern "C" fn prepare(length: usize) -> *mut u16 {
    BUFFERS.with_borrow_mut(|buffers| {
        buffers.input.resize(length, 0);
        buffers.input.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn compress() -> usize {
    BUFFERS.with_borrow_mut(|buffers| {
        buffers.bytes.clear();
        buffers.bytes.extend(
            lz_str::compress(buffers.input.as_slice())
                .into_iter()
                .flat_map(u16::to_be_bytes),
        );
        buffers.output.clear();
        STANDARD.encode_string(&buffers.bytes, &mut buffers.output);
        buffers.output.len()
    })
}

#[no_mangle]
pub extern "C" fn output() -> *const u8 {
    BUFFERS.with_borrow(|buffers| buffers.output.as_ptr())
}
