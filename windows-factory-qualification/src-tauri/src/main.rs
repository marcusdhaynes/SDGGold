#![cfg_attr(not(debug_assertions),windows_subsystem="windows")]
include!(concat!(env!("OUT_DIR"),"/embedded.rs"));
fn origin(uri:&tauri::http::Uri)->bool{
 // Wry maps the Windows HTTP virtual origin back to its exact registered internal protocol.
 let scheme=uri.scheme_str();let host=uri.authority().map(|a|a.as_str());
 (scheme==Some("sur")&&host==Some("localhost"))||(scheme==Some("http")&&host==Some("sur.localhost"))
}
fn local_blob(url:&str)->bool{
 let Some(id)=url.strip_prefix("blob:http://sur.localhost/")else{return false};
 id.as_bytes().len()==36&&id.as_bytes().iter().enumerate().all(|(i,b)|if [8,13,18,23].contains(&i){*b==b'-'}else{b.is_ascii_hexdigit()})
}
fn path(raw:&str)->Option<String>{
 let p=raw.strip_prefix('/')?;if p.is_empty(){return Some("index.html".into())}
 let mut out=Vec::new();let b=p.as_bytes();let mut i=0;
 while i<b.len(){if b[i]==b'%'{
  if i+2>=b.len(){return None}
  let h=(b[i+1] as char).to_digit(16)?;let l=(b[i+2] as char).to_digit(16)?;
  out.push(((h<<4)|l) as u8);i+=3;
 }else{out.push(b[i]);i+=1}}
 let p=String::from_utf8(out).ok()?;
 if p.contains(['\\',':','\0','%','/'])||p.len()>160||p=="."||p==".."{return None}
 Some(p)
}
fn mime(p:&str)->&'static str{match p.rsplit('.').next().unwrap_or(""){
 "html"=>"text/html; charset=utf-8","css"=>"text/css; charset=utf-8","js"=>"text/javascript; charset=utf-8","json"=>"application/json; charset=utf-8","jsonl"=>"application/x-ndjson; charset=utf-8","md"=>"text/markdown; charset=utf-8","webmanifest"=>"application/manifest+json","svg"=>"image/svg+xml",_=>"application/octet-stream"
}}
fn response(status:u16,kind:&str,body:Vec<u8>)->tauri::http::Response<Vec<u8>>{
 tauri::http::Response::builder().status(status).header("Content-Type",kind)
 .header("X-Content-Type-Options","nosniff")
 // Local-only guest factory: no cloud, auth, model, CDN or arbitrary network requests.
 .header("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; font-src 'self' data:; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
 .header("Permissions-Policy","microphone=(), camera=(), geolocation=()").body(body).unwrap()
}
fn main(){
 tauri::Builder::default()
 .register_uri_scheme_protocol("sur",|_ctx,r|{
  if r.method()!=tauri::http::Method::GET||!origin(r.uri()){return response(403,"text/plain",vec![])}
  let Some(p)=path(r.uri().path()) else{return response(403,"text/plain",vec![])};
  match asset(&p){Some(b)=>response(200,mime(&p),b.to_vec()),None=>response(404,"text/plain",vec![])}
 })
 .setup(|app|{
  tauri::WebviewWindowBuilder::new(app,"main",tauri::WebviewUrl::App("index.html".into()))
   .title("SDGGold").inner_size(1200.,800.).disable_drag_drop_handler()
   .on_navigation(|url|{
      local_blob(url.as_str())||(url.scheme()=="http"&&matches!(url.host_str(),Some("tauri.localhost")|Some("sur.localhost"))&&url.port().is_none()&&url.username().is_empty()&&url.password().is_none())
   })
   .on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny)
   .on_download(|view,event| match event{
      tauri::webview::DownloadEvent::Requested{url,destination}=>{
        // User-triggered local Blob text/JSON exports only; no other origins or overwrites.
        view.url().ok().map(|current|current.origin().ascii_serialization()=="http://sur.localhost").unwrap_or(false)
        &&local_blob(url.as_str())&&destination.is_absolute()&&!destination.exists()
        &&matches!(destination.extension().and_then(|s|s.to_str()),Some("json"|"jsonl"|"md"|"txt"))
      },
      _=>true
   }).build()?;
  Ok(())
 })
 .run(tauri::generate_context!()).expect("SDGGold immutable offline factory");
}
#[cfg(test)]
mod factory_tests{
 use super::*;
 #[test]fn path_policy(){assert_eq!(path("/").as_deref(),Some("index.html"));assert_eq!(path("/index.html").as_deref(),Some("index.html"));for bad in ["/../x","/%2e%2e/x","/a%5cb","/C:%5cx","//x","/%00x","/a%252ex","/a//b","/a/b"]{assert!(path(bad).is_none(),"{bad}");}}
 #[test]fn origin_policy(){assert!(origin(&"http://sur.localhost/index.html".parse().unwrap()));assert!(origin(&"sur://localhost/index.html".parse().unwrap()));for bad in ["http://tauri.localhost/","http://sur.localhost.evil.invalid/","sur://evil.invalid/","sur://localhost:88/","http://a@sur.localhost/","https://sur.localhost/"]{assert!(!origin(&bad.parse().unwrap()),"{bad}")}}
 #[test]fn blob_policy(){assert!(local_blob("blob:http://sur.localhost/01234567-abcd-1234-abcd-0123456789ab"));for bad in ["blob:https://evil.invalid/01234567-abcd-1234-abcd-0123456789ab","blob:http://sur.localhost.evil.invalid/01234567-abcd-1234-abcd-0123456789ab","blob:http://sur.localhost/../x","blob:null/x"]{assert!(!local_blob(bad))}}
 #[test]fn embedded_policy(){for good in ["index.html","app.js","course-package.js","EXAMPLE_COMPLETE_COURSE.json","EXAMPLE_BATCH_B001.jsonl","architect-store.js","study-engine.js","icon.svg"]{assert!(asset(good).is_some())}for bad in ["../README.md","sw.js","C715.json","C:/Windows/system.ini","state.json","sur/slots/current/index.html","android-preview/native-save.js"]{assert!(asset(bad).is_none(),"{bad}")}}
}
