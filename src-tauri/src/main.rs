// Windows opens a console window for a binary built as a console application, which
// a teacher would see appear behind the gradebook. Release builds say they are a
// windowed application instead; debug builds keep the console, where panics are read.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    greatbook_lib::run()
}
