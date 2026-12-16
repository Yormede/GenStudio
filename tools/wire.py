import json
for f,ids in [("video_minimax_h3_t2v",["140:135","140:136","140:125","140:134","140:131"]),("video_minimax_h3_i2v",["105:122","105:123","105:9","105:121","105:104","119","115"]),("video_minimax_h3_r2v",["141","142","136","145","124"]),("image_qwen_image_2_1_image_edit",["459:468","459:484","459:485","459:474","472"]),("image_qwen_image_2_1_turbo_t2i",["459:474","459:452"]),("3d_pixal3d_trellis2_image_to_model",["248","314","315","318","322","247","282","285"])]:
    d=json.load(open(rf"C:\GenStudio\workflows\api\{f}.api.json",encoding="utf-8"))
    print("##",f)
    for i in ids:
        n=d.get(i); 
        if not n: print(" ",i,"MISSING"); continue
        ins={k:(v if not isinstance(v,str) else v[:40]) for k,v in n["inputs"].items() if k!="viewport_state"}
        print(" ",i,n["class_type"],json.dumps(ins,ensure_ascii=True)[:400])
