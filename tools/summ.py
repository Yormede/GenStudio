import json,sys,glob,os
for f in sorted(glob.glob(r"C:\GenStudio\workflows\api\*.api.json")):
    d=json.load(open(f,encoding='utf-8')); print('##',os.path.basename(f))
    for k,v in d.items():
        sc={a:(b if not isinstance(b,str) or len(b)<70 else b[:70]+'…') for a,b in v['inputs'].items() if not isinstance(b,list)}
        print(f"  {k} {v['class_type']} {json.dumps(sc,ensure_ascii=True)[:260]}")

