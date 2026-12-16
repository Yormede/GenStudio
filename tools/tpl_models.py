import json,sys,glob,os
base=sys.argv[1]
names=sys.argv[2:]
for n in names:
    p=os.path.join(base,n+'.json')
    d=json.load(open(p,encoding='utf-8'))
    nodes=list(d.get('nodes',[]))
    for sg in d.get('definitions',{}).get('subgraphs',[]): nodes+=sg.get('nodes',[])
    seen=set()
    print('##',n)
    for nd in nodes:
        for m in (nd.get('properties',{}) or {}).get('models',[]) or []:
            k=m.get('name')
            if k in seen: continue
            seen.add(k); print('  ',m.get('directory'),'|',k,'|',m.get('url'))
