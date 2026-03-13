#![no_std]
#![feature(alloc_error_handler)]

extern crate alloc;

use miden::*;

use crate::bindings::miden::burny_wallet::burny_wallet;

#[note]
struct FundNote;

#[note]
impl FundNote {
    #[note_script]
    fn run(self, _arg: Word) {
        let assets = active_note::get_assets();
        for asset in assets {
            burny_wallet::receive_asset(asset);
        }
    }
}
