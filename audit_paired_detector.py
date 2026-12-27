"""One bounded public benchmark for the exact released detector. No writes to Hub."""
import hashlib
import json
import math
import random
import re
import statistics
import subprocess
import time
import os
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
OLD_OFFSETS=(523,1571,2618,3665,4713,5760,6807,7855,8902,9949,10997,12044,13091,14139,15186,16233,17281,18328,19375,20423,21470,22517,23565,24612)
OFFSETS=(261,1309,2356,3403,4451,5498,6545,7593,8640,9687,10735,11782,12829,13877,14924,15971,17019,18066,19113,20161,21208,22255,23303,24350)
CANDIDATE_REV="67317e31bc0088a46ddda375fa681d8920d7f674"
CANDIDATE_URL="https://huggingface.co/onnx-community/yolov10s/resolve/"+CANDIDATE_REV+"/onnx/model.onnx"
CANDIDATE_SHA="e2df1b4f5190e1ab4b7305181b2a80eb84ed7cc36d11aee0318781e91b0ad0b8"
CANDIDATE_BYTES=29187904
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
    assert OFFSETS==tuple(math.floor((i+.25)*25136/24) for i in range(24))
    assert not set(OFFSETS)&set(OLD_OFFSETS)
    old_views=set()
    old_metadata_bytes=0
    # Metadata-only old offset lookups to exclude source video groups; no old
    # image is requested, downloaded, or inferred.
    for offset in OLD_OFFSETS:
        raw=get(API+urlencode(dict(dataset=DATASET,config="default",split="train",offset=offset,length=1)),1_000_000,"row")
        old_metadata_bytes+=len(raw)
        d=json.loads(raw);assert d["num_rows_total"]==25136 and not d["partial"]
        assert len(d["rows"])==1 and d["rows"][0]["row_idx"]==offset
        rec=d["rows"][0]["row"];name=rec["fname"];assert re.fullmatch(r"\d+-\d+\.jpg",name)
        u=urlsplit(rec["img"]["src"])
        assert u.scheme=="https" and u.hostname=="datasets-server.huggingface.co"
        assert u.path==f"/cached-assets/{DATASET}/--/{REVISION}/--/default/train/{offset}/img/image.jpg"
        old_views.add(name.split("-")[0])
    assert len(old_views)==len(OLD_OFFSETS)
    for i,offset in enumerate(OFFSETS):
        raw=get(API+urlencode(dict(dataset=DATASET,config="default",split="train",offset=offset,length=1)),1_000_000,"row")
        metadata_bytes+=len(raw)
        doc=json.loads(raw);assert doc["num_rows_total"]==25136 and not doc["partial"]
        entries=doc["rows"];assert len(entries)==1 and entries[0]["row_idx"]==offset
        rec=entries[0]["row"];assert not entries[0].get("truncated_cells")
        name=rec["fname"];assert re.fullmatch(r"\d+-\d+\.jpg",name) and name not in seen
        assert rec["label"]["name"]==name
        group=name.split("-")[0]
        assert group not in old_views and group not in views,"Source-video disjointness failed"
        seen.add(name);views.add(group)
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
        "metadata_bytes":metadata_bytes,"old_group_metadata_bytes":old_metadata_bytes,"overlapping_prior_source_videos":len(old_views&views),"image_bytes":image_bytes,"sample_manifest_sha256":manifest.hexdigest(),
        "reference_boxes":sum(len(x["items"]) for x in refs),"manualShape_true":sum(x["manual"] for x in refs),
        "timeofday":dict(Counter(x["timeofday"] for x in refs))}),flush=True)
    return refs

def prepare(folder):
    for name,(digest,limit) in ASSETS.items():
        raw=get(HUB+name,limit,"public model/runtime")
        assert hashlib.sha256(raw).hexdigest()==digest
        if name=="yolo.onnx":assert len(raw)==9386116
        (folder/name).write_bytes(raw)
    candidate=get(CANDIDATE_URL,CANDIDATE_BYTES,"candidate public model")
    assert len(candidate)==CANDIDATE_BYTES and hashlib.sha256(candidate).hexdigest()==CANDIDATE_SHA
    (folder/"candidate.onnx").write_bytes(candidate)
    print(json.dumps({"candidate_revision":CANDIDATE_REV,"candidate_sha256":CANDIDATE_SHA,"candidate_bytes":len(candidate),"baseline_bytes":ASSETS["yolo.onnx"][1]}),flush=True)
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
    # Only filename selection differs from the released session initialization.
    init=init.replace("'./yolo.onnx'","(new URL(location.href).searchParams.get('variant')==='s'?'./candidate.onnx':'./yolo.onnx')")
    guard=("const actual=session;"
           "session={outputNames:actual.outputNames,run:async (...args)=>{const out=await actual.run(...args);"
           "const t=out[actual.outputNames[0]];if(t.type!=='float32'||JSON.stringify(t.dims)!=='[1,300,6]')throw Error('Incompatible output shape');"
           "return out;}};")
    js=("const categories="+categories+";let ort,session,video;"
        "const cv=document.createElement('canvas');cv.width=864;"
        +detector+"\n"+init+";\n"+guard+
        "window.detectFrame=async (i)=>{video=new Image();video.src='frame-'+i+'.jpg';await video.decode();"
        "if(video.naturalWidth!==848||video.naturalHeight!==480)throw Error('Unexpected dimensions');"
        "cv.height=Math.max(1,Math.round(864*video.naturalHeight/video.naturalWidth));"
        "const started=performance.now();const out=await detect();const ms=performance.now()-started;return {ms,boxes:out.map(([l,t,r,b,k])=>[[l*848/cv.width,t*480/cv.height,r*848/cv.width,b*480/cv.height],k])};};")
    (folder/"index.html").write_text('<!doctype html><meta charset="utf-8"><script type="module" src="runner.mjs"></script>')
    (folder/"runner.mjs").write_text(js)
    print("Exact published model/runtime bytes and released detector/initialization verified; input is still image, same canvas scaling as video.",flush=True)

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

def browser_tree_rss_mib():
    # Sum RSS of Python descendant processes, shared pages may be double counted.
    rows=subprocess.check_output(["ps","-eo","pid=,ppid=,rss="],text=True)
    info=[tuple(map(int,line.split())) for line in rows.splitlines()]
    descendants={os.getpid()}
    while True:
        more={pid for pid,ppid,_ in info if ppid in descendants}
        if more<=descendants:break
        descendants|=more
    return sum(rss for pid,ppid,rss in info if pid in descendants and pid!=os.getpid())/1024

def infer(folder,variant):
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
                rss_before=browser_tree_rss_mib()
                started=time.perf_counter()
                page.goto(base+"?variant="+variant,wait_until="networkidle",timeout=60_000)
                page.wait_for_function("typeof window.detectFrame==='function'",timeout=90_000)
                init_ms=(time.perf_counter()-started)*1000
                rss_ready=browser_tree_rss_mib()
                rss_samples=[rss_ready]
                preds=[];latencies=[]
                for i in range(len(OFFSETS)):
                    item=page.evaluate("i=>window.detectFrame(i)",i)
                    preds.append(item["boxes"]);latencies.append(item["ms"])
                    rss_samples.append(browser_tree_rss_mib())
                assert not errors and all(math.isfinite(t) and t>0 for t in latencies)
                warm=sorted(latencies[1:])
                print(json.dumps({"variant":variant,"local_model_init_wall_ms":init_ms,
                    "cold_first_detector_ms":latencies[0],"warm_detector_p50_ms":statistics.median(warm),
                    "warm_detector_p95_ms":warm[math.ceil(.95*len(warm))-1],"warm_n":len(warm),
                    "descendant_rss_before_mib":rss_before,"descendant_rss_ready_mib":rss_ready,
                    "descendant_rss_max_sampled_mib":max(rss_samples),
                    "rss_max_minus_before_mib":max(rss_samples)-rss_before,
                    "tensor_shape":"float32[1,300,6]"}),flush=True)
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

def evaluate(preds,refs,variant):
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
    result={"variant":variant,"neutral_vehicle":metrics(*sums(neutral)),
        "mean_absolute_count_error_per_frame":sum(neutral_error)/len(neutral_error),
        "typed":{kind:metrics(*vals) for kind,vals in typed.items()},
        "typed_micro":metrics(*sums(typed.values())),"ambiguous_gt_count":ambiguous,
        "typed_ignored_predictions":ignored,
        "descriptive_frame_bootstrap_f1_95pct":[boots[int(.025*len(boots))],boots[min(len(boots)-1,int(.975*len(boots)))]] if boots else None}
    print(json.dumps(result),flush=True)
    return result,neutral


def main():
    with tempfile.TemporaryDirectory(prefix="smarttraffic-sample-") as tmp:
        folder=Path(tmp)
        refs=gather(folder);prepare(folder)
        n,rows_n=evaluate(infer(folder,"n"),refs,"n")
        s,rows_s=evaluate(infer(folder,"s"),refs,"s")
        p=n["neutral_vehicle"];q=s["neutral_vehicle"]
        assert all(v is not None for v in (p["recall"],q["recall"],p["precision"],q["precision"]))
        recall_delta=q["recall"]-p["recall"];precision_delta=q["precision"]-p["precision"]
        mae_delta=s["mean_absolute_count_error_per_frame"]-n["mean_absolute_count_error_per_frame"]
        materially_better=recall_delta>=.10 and precision_delta>=-.05 and mae_delta<=0
        rng=random.Random(20261228);deltas=[]
        for _ in range(1000):
            idx=[rng.randrange(len(refs)) for _ in refs]
            a=metrics(*(sum(rows_n[i][j] for i in idx) for j in range(3)))["f1"]
            b=metrics(*(sum(rows_s[i][j] for i in idx) for j in range(3)))["f1"]
            if a is not None and b is not None:deltas.append(b-a)
        deltas.sort()
        print(json.dumps({"neutral_recall_delta":recall_delta,"neutral_precision_delta":precision_delta,
            "mean_absolute_count_error_delta":mae_delta,"material_bar_met":materially_better,
            "paired_frame_bootstrap_f1_delta_descriptive_95pct":[deltas[int(.025*len(deltas))],deltas[min(len(deltas)-1,int(.975*len(deltas)))]] if deltas else None}),flush=True)
        print("Detection-only research, no tuning, no fixed-camera tracking/crossing, AP or training independence claim. Separate local WASM sessions, first detector excluded from warm latency, RSS proxy not unique/peak memory.",flush=True)

if __name__=="__main__":
    main()
