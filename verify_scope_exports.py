"""Actual Chromium, generated nonprivate video, scripted zero detections only."""
import csv, io, subprocess, tempfile, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parent
BASE="a90e14c891e8f2c0bec977579646c99defe8c536"
MODEL="export const env={wasm:{}};export class Tensor{};export const InferenceSession={create:async()=>({outputNames:['out'],run:async()=>({out:{data:[]}})})}"
def arm(browser,url,prior,fixture):
    page=browser.new_page(accept_downloads=True)
    errors=[]
    page.on("pageerror",lambda x:errors.append(str(x)))
    def route(r):
        if r.request.url==url+"ort.wasm.min.mjs":r.fulfill(body=MODEL,content_type="text/javascript")
        elif prior is not None and r.request.url==url+"app.js":r.fulfill(body=prior,content_type="text/javascript")
        elif r.request.url.startswith(url):r.continue_()
        else:r.abort()
    page.route("**/*",route)
    def download(selector,name):
        with page.expect_download() as d:page.locator(selector).click()
        assert d.value.suggested_filename==name
        return d.value.path().read_text(encoding="utf-8-sig")
    def scope():
        return next(csv.DictReader(io.StringIO(download("#scopeSave","analysis-scope.csv"))))
    try:
        page.goto(url);expect(page.locator("#csv")).to_be_enabled()
        sample=download("#csv","traffic.csv")
        if prior is None:
            s=scope();assert (s["source_kind"],s["analyzed_frames"],s["crossings"],s["up"],s["down"])==("sample","210","7","2","5")
            assert all(s[k]=="" for k in ["sampling_fps","video_duration_s","selection_end_exclusive_s","last_sample_s"])
        results=[]
        for fps,end,last in [(5,"48","47.8"),(10,"24","23.9")]:
            page.locator("#fps").select_option(str(fps))
            page.locator("#videoFile").set_input_files(str(fixture))
            expect(page.locator("#run")).to_be_enabled(timeout=30000)
            if prior is None:expect(page.locator("#scopeSave")).to_be_disabled()
            page.locator("#run").click()
            expect(page.locator("#csv")).to_be_enabled(timeout=90000)
            event=download("#csv","traffic.csv");assert event=="frame,track,kind,direction"
            page.locator("#refUp").fill("0");page.locator("#refDown").fill("0")
            counts=list(csv.DictReader(io.StringIO(download("#auditSave","counts.csv"))))
            old=[list(r.values())[:6] for r in counts]
            if prior is None:
                s=scope();assert (s["analysis_status"],s["analyzed_frames"],s["sampling_fps"],s["video_duration_s"],s["selection_end_exclusive_s"],s["last_sample_s"],s["crossings"])==("capped","240",str(fps),"60",end,last,"0"),s
                assert all(r["selection_end_exclusive_s"]==end and r["sampling_fps"]==str(fps) for r in counts)
            results.append((event,old))
            page.locator("#line").fill("55")
            expect(page.locator("#csv")).to_be_disabled()
            if prior is None:expect(page.locator("#scopeSave")).to_be_disabled()
            page.locator("#reset").click()
        assert results[0]==results[1]
        assert not errors,errors
        return sample,results
    finally:page.close()
if __name__=="__main__":
    prior=subprocess.check_output(["git","show",BASE+":webapp/app.js"],cwd=ROOT)
    with tempfile.TemporaryDirectory() as td:
        f=Path(td)/"synthetic.mp4"
        import imageio_ffmpeg
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),"-y","-loglevel","error","-f","lavfi","-i","color=c=blue:s=160x90:r=10:d=60","-c:v","libx264","-pix_fmt","yuv420p",str(f)],check=True)
        server=ThreadingHTTPServer(("127.0.0.1",0),lambda *a,**kw:SimpleHTTPRequestHandler(*a,directory=str(ROOT/"webapp"),**kw))
        t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
        try:
            with sync_playwright() as p:
                b=p.chromium.launch(headless=True,args=["--no-sandbox"])
                try:
                    url=f"http://127.0.0.1:{server.server_port}/"
                    assert arm(b,url,prior,f)==arm(b,url,None,f)
                    print("Native 60s video, 5/10 fps, identical legacy event/count values; exact scope 48/24 seconds, sample 7 events unchanged; scripted zero detections only.")
                finally:b.close()
        finally:server.shutdown();server.server_close();t.join()
