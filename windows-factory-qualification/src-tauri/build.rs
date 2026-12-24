use std::{fs,path::PathBuf};
fn main(){
 let root=PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().unwrap();
 let out=PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
 let mut code=String::from("fn asset(p:&str)->Option<&'static [u8]>{match p{");
 let dir=out.join("sdggold-public-embedded");fs::create_dir_all(&dir).unwrap();
 // Existing SUR allowlist: original published app and authored public sample fixtures only.
 let names=["index.html","styles.css","graph-tracks.css","graph-layout.js","layout-controls.css","tree-gestures.js","architect.css","settings.css","app.js","study-engine.js","progress-sync.js","somniel-login.js","course-package.js","architect-store.js","course-cloud.js","studio-copy-kit.js","course-studio.js","settings-reference.js","settings-ui.js","settings-panel.html","architect-panel.html","CHATGPT_COURSE_TEMPLATE.md","EXAMPLE_COMPLETE_COURSE.json","EXAMPLE_BATCH_B001.jsonl","EXAMPLE_BATCH_B002.jsonl","EXAMPLE_BATCH_B003.jsonl","COURSE_PACKAGE_SCHEMA.json","icon.svg","manifest.webmanifest","tts.js"];
 for name in names {
  assert!(!name.to_ascii_lowercase().contains("c715")&&name!="sw.js"&&!name.contains('/'));
  let p=root.join(name);
  assert!(p.is_file()&&!fs::symlink_metadata(&p).unwrap().file_type().is_symlink(),"missing/nonregular public asset {name}");
  let dest=dir.join(name);fs::copy(&p,&dest).unwrap();
  println!("cargo:rerun-if-changed={}",p.display());
  code+=&format!("{name:?}=>Some(include_bytes!({:?})),",dest.to_str().unwrap());
 }
 code+="_=>None,}}";fs::write(out.join("embedded.rs"),code).unwrap();tauri_build::build();
}
