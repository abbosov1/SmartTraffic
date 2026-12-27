"""One bounded public benchmark for the exact released detector. No writes to Hub."""
import hashlib
import json
import math
import random
import re
import shutil
import tempfile
import threading
from collections import Counter
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

ROOT=Path(__file__).resolve().parent
PARENT="f2b8994a76dc8e4a4efc21b654f5bee9cde3a56e"
REVISION="5aad23e6089ca8a5a1ab0805cdb2aef272cca3df"
DATASET="SamaAI/sama-drives-california"
OFFSETS=(523,1571,2618,3665,4713,5760,6807,7855,8902,9949,10997,12044,13091,14139,15186,16233,17281,18328,19375,20423,21470,22517,23565,24612)
ASSETS={
    "yolo.onnx":("a77dd863933f184a19e84361c64b788228a7c7dacc2c78939239a96ad3efca3b",9386116),
    "ort-wasm-simd-threaded.wasm":("45eaee27761ad883742a8d4b8fce1538d60ce43b51adf1726fafccc59b8c1a15",20_000_000)
}
CODE={"app.js":"b71886216d292567c4a97aa66873c81212beaeee",
      "ort-wasm-simd-threaded.mjs":"5843b5ef3e8baf09cbde7feb26d2ec1e16990c37",
      "ort.wasm.min.mjs":"c55556a5579c5fb3b98e283cdf821e7bc1c1636e"}
TYPES={"Car":"car","SUV":"car","Truck":"truck","Bus":"bus","Motorbikes":"motorcycle",
       "Van":None,"Other LV":None}
IGNORED={"Bicycles"}
CLASSES=("car","truck","bus","motorcycle")
API="https://datasets-server.huggingface.co/rows?"
HUB="https://huggingface.co/spaces/abbosov/smart-traffic/resolve/"+PARENT+"/"

def get(url,limit,kind):
    # Never print signed image URLs or any data.
    try:
        with urlopen(Request(url,headers={"User-Agent":"SmartTraffic-bounded-evaluation/1.0"}),timeout=35) as r:
            if urlsplit(r.url).scheme!="https":raise ValueError("insecure redirect")
            if kind in ("row","image") and urlsplit(r.url).hostname!="datasets-server.huggingface.co":
                raise ValueError("unexpected dataset redirect")
            content=r.read(limit+1)
        if len(content)>limit:raise ValueError("over cap")
        return content
    except Exception as e:
        raise RuntimeError(f"{kind} read failed ({type(e).__name__})") from None

def git_blob(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()

def gather(folder):
    # Freeze all references before any detector inference. The API image URL carries
    # the exact pinned repository revision; fail closed if it moved.
    refs=[];seen=set();views=set();metadata_bytes=0;image_bytes=0;manifest=hashlib.sha256()
    assert OFFSETS==tuple(math.floor((i+.5)*25136/24) for i in range(24))
    for i,offset in enumerate(OFFSETS):
        raw=get(API+urlencode(dict(dataset=DATASET,config="default",split="train",offset=offset,length=1)),1_000_000,"row")
        metadata_bytes+=len(raw)
        doc=json.loads(raw);assert doc["num_rows_total"]==25136 and not doc["partial"]
        entries=doc["rows"];assert len(entries)==1 and entries[0]["row_idx"]==offset
        rec=entries[0]["row"];assert not entries[0].get("truncated_cells")
        name=rec["fname"];assert re.fullmatch(r"\d+-\d+\.jpg",name) and name not in seen
        assert rec["label"]["name"]==name
        seen.add(name);views.add(name.split("-")[0])
        img=rec["img"];url=img["src"];u=urlsplit(url)
        assert u.scheme=="https" and u.hostname=="datasets-server.huggingface.co"
        assert u.path==f"/cached-assets/{DATASET}/--/{REVISION}/--/default/train/{offset}/img/image.jpg"
        assert (img["width"],img["height"])==(848,480)
        image=get(url,1_000_000,"image")
        assert image[:2]==b"\xff\xd8";image_bytes+=len(image)
        (folder/f"frame-{i}.jpg").write_bytes(image)
        items=[];manual=0
        for label in rec["label"]["labels"]:
            cat=label["category"]
            if not cat.startswith("Vehicles | "):continue
            kind=cat.split(" | ",1)[1]
            if kind in IGNORED:continue
            assert kind in TYPES,"Unknown vehicle category"
            b=label["box2d"];box=[b["x1"],b["y1"],b["x2"],b["y2"]]
            assert 0<=box[0]<box[2]<=848 and 0<=box[1]<box[3]<=480
            assert isinstance(label["manualShape"],bool)
            manual+=int(label["manualShape"])
            items.append((box,TYPES[kind]))
        refs.append({"items":items,"manual":manual,"timeofday":rec["label"]["attributes"]["timeofday"]})
        manifest.update(json.dumps([offset,name,hashlib.sha256(image).hexdigest(),items,manual],sort_keys=True,separators=(",",":")).encode())
    print(json.dumps({"dataset_revision":REVISION,"sample_frames":len(refs),"different_source_videos":len(views),
        "metadata_bytes":metadata_bytes,"image_bytes":image_bytes,"sample_manifest_sha256":manifest.hexdigest(),
        "reference_boxes":sum(len(x["items"]) for x in refs),"manualShape_true":sum(x["manual"] for x in refs),
        "timeofday":dict(Counter(x["timeofday"] for x in refs))}),flush=True)
    return refs

def prepare(folder):
    for name,(digest,limit) in ASSETS.items():
        raw=get(HUB+name,limit,"public model/runtime")
        assert hashlib.sha256(raw).hexdigest()==digest
        if name=="yolo.onnx":assert len(raw)==9386116
        (folder/name).write_bytes(raw)
    for name,githash in CODE.items():
        data=(ROOT/"webapp"/name).read_bytes()
        assert git_blob(data)==githash
        # Also compare exact hosted public immutable code bytes; no credentials.
        assert get(HUB+name,100_000,"hosted code")==data
        if name!="app.js":(folder/name).write_bytes(data)
    src=(ROOT/"webapp"/"app.js").read_text()
    start=src.index("const sq=document.createElement('canvas')")
    end=src.index("$('#stop').onclick",start)
    detector=src[start:end] # exact released detect() and its 640x640 canvas
    assert "pred[i+4]>=.35" in detector
    categories=re.search(r"categories=(\{2:'car',3:'motorcycle',5:'bus',7:'truck'\})",src)[1]
    init=re.search(r"ort=await import\('\./ort\.wasm\.min\.mjs'\);ort\.env\.wasm\.numThreads=1;ort\.env\.wasm\.wasmPaths=new URL\('\./',location\.href\)\.href;session=await ort\.InferenceSession\.create\('\./yolo\.onnx',\{executionProviders:\['wasm'\]\}\)",src)[0]
    js=("const categories="+categories+";let ort,session,video;"
        "const cv=document.createElement('canvas');cv.width=864;"
        +detector+"\n"+init+";\n"
        "window.detectFrame=async (i)=>{video=new Image();video.src='frame-'+i+'.jpg';await video.decode();"
        "if(video.naturalWidth!==848||video.naturalHeight!==480)throw Error('Unexpected dimensions');"
        "cv.height=Math.max(1,Math.round(864*video.naturalHeight/video.naturalWidth));"
        "const out=await detect();return out.map(([l,t,r,b,k])=>[[l*848/cv.width,t*480/cv.height,r*848/cv.width,b*480/cv.height],k]);};")
    (folder/"index.html").write_text('<!doctype html><meta charset="utf-8"><script type="module" src="runner.mjs"></script>')
    (folder/"runner.mjs").write_text(js)
    print("Exact published model/runtime bytes and released detector/initialization verified; input is still image, same canvas scaling as video.",flush=True)

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

def infer(folder):
    from playwright.sync_api import sync_playwright
    server=ThreadingHTTPServer(("127.0.0.1",0),lambda *a,**kw:Handler(*a,directory=str(folder),**kw))
    th=threading.Thread(target=server.serve_forever,daemon=True);th.start()
    base="http://127.0.0.1:"+str(server.server_port)+"/"
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True,args=["--no-sandbox"])
            page=browser.new_page();page.set_default_timeout(60_000)
            errors=[]
            page.on("pageerror",lambda e:errors.append(type(e).__name__))
            page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
            try:
                page.goto(base,wait_until="networkidle",timeout=60_000)
                page.wait_for_function("typeof window.detectFrame==='function'",timeout=90_000)
                preds=[page.evaluate("i=>window.detectFrame(i)",i) for i in range(len(OFFSETS))]
                assert not errors
            finally:
                browser.close()
            return preds
    finally:
        server.shutdown();server.server_close();th.join()

def iou(a,b):
    x=max(0,min(a[2],b[2])-max(a[0],b[0]))
    y=max(0,min(a[3],b[3])-max(a[1],b[1]))
    inter=x*y
    union=(a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-inter
    return inter/union if union>0 else 0

def match(pred,ref,typed=False):
    pairs=[]
    for p,(a,k) in enumerate(pred):
        for r,(b,label) in enumerate(ref):
            if typed and label!=k:continue
            overlap=iou(a,b)
            if overlap>=.5:pairs.append((-overlap,p,r))
    used_p=set();used_r=set()
    for _,p,r in sorted(pairs):
        if p not in used_p and r not in used_r:used_p.add(p);used_r.add(r)
    return used_p,used_r

def metrics(tp,fp,fn):
    p=tp/(tp+fp) if tp+fp else None
    r=tp/(tp+fn) if tp+fn else None
    f=2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else None
    return dict(tp=tp,fp=fp,fn=fn,precision=p,recall=r,f1=f)

def evaluate(preds,refs):
    neutral=[];typed={c:[0,0,0] for c in CLASSES};neutral_error=[];ambiguous=0;ignored=0
    for pred,row in zip(preds,refs):
        # Compare in original image coordinates and clip to image bounds.
        valid=[]
        for box,label in pred:
            assert label in CLASSES and len(box)==4 and all(math.isfinite(v) for v in box)
            box=[max(0,min(848,box[0])),max(0,min(480,box[1])),
                 max(0,min(848,box[2])),max(0,min(480,box[3]))]
            # Outside-image predictions still count as unmatched, with zero IoU.
            valid.append((box,label))
        ref=row["items"]
        pn,rn=match(valid,ref)
        neutral.append((len(pn),len(valid)-len(pn),len(ref)-len(rn)))
        neutral_error.append(abs(len(valid)-len(ref)))
        direct=[x for x in ref if x[1] is not None]
        amb=[x for x in ref if x[1] is None];ambiguous+=len(amb)
        pt,rt=match(valid,direct,typed=True)
        # Only unmatched predictions may be assigned to ambiguous Van/Other LV,
        # one-to-one, and ignored for the typed report (not neutral).
        unmatched=[(p,x) for p,x in enumerate(valid) if p not in pt]
        pa,_=match([x for p,x in unmatched],amb)
        ignore={unmatched[p][0] for p in pa};ignored+=len(ignore)
        for p,(_,kind) in enumerate(valid):
            if p in pt:typed[kind][0]+=1
            elif p not in ignore:typed[kind][1]+=1
        for r,(_,kind) in enumerate(direct):
            if r not in rt:typed[kind][2]+=1
    sums=lambda rows:tuple(sum(v) for v in zip(*rows))
    rng=random.Random(20261228)
    boots=[metrics(*sums([rng.choice(neutral) for _ in neutral]))["f1"] for _ in range(1000)]
    boots=sorted(v for v in boots if v is not None)
    print(json.dumps({"neutral_vehicle":metrics(*sums(neutral)),
        "mean_absolute_count_error_per_frame":sum(neutral_error)/len(neutral_error),
        "typed":{kind:metrics(*vals) for kind,vals in typed.items()},
        "typed_micro":metrics(*sums(typed.values())),"ambiguous_gt_count":ambiguous,
        "typed_ignored_predictions":ignored,
        "descriptive_frame_bootstrap_f1_95pct":[boots[int(.025*len(boots))],boots[min(len(boots)-1,int(.975*len(boots)))]] if boots else None}),flush=True)
    print("Detection-only, 24 precommitted blurred dashcam frames, fixed threshold .35, IoU .5. Not AP, tracking/crossing, training-disjoint proof or generalizable accuracy.",flush=True)

def main():
    with tempfile.TemporaryDirectory(prefix="smarttraffic-sample-") as tmp:
        folder=Path(tmp)
        refs=gather(folder);prepare(folder);evaluate(infer(folder),refs)

if __name__=="__main__":
    main()
