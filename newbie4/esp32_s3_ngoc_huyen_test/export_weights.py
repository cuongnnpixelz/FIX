"""Export reviewed TiHon FP32 tensors, selecting only Ngoc Huyen's voice rows."""
from pathlib import Path
import json
import hashlib
import struct
import unicodedata
import numpy as np

ROOT=Path(__file__).resolve().parent


def load():
    data=(ROOT/'upstream/model.safetensors').read_bytes()
    length=struct.unpack('<Q',data[:8])[0]
    header=json.loads(data[8:8+length])
    weights={}
    for name,entry in header.items():
        if name=='__metadata__':continue
        assert entry['dtype']=='F32'
        lo,hi=entry['data_offsets']
        weights[name]=np.frombuffer(data[8+length+lo:8+length+hi],dtype='<f4').reshape(entry['shape']).copy()
    return weights


def main():
    weights=load();fw=ROOT/'ngoc_huyen';fw.mkdir(exist_ok=True)
    header=['#pragma once','namespace TiHonWeights {','struct Tensor { const char* name; const float* values; int count; };','const float* get(const char* name);','}']
    cpp=['#include "weights.h"','#include <string.h>','namespace TiHonWeights {']
    tensors=[];counts={};total=0
    for i,(name,array) in enumerate(weights.items()):
        if name in ('speaker_embedding.weight','speaker_film.weight','f0_mean','f0_std'):array=array[:1]
        counts[name]=list(array.shape);total+=array.size
        literals=[]
        for value in array.ravel():
            text=format(float(value),'.9g')
            if '.' not in text and 'e' not in text:text+='.0'
            literals.append(text+'f')
        cpp.append(f'alignas(16) static const float tensor_{i}[] = {{'+','.join(literals)+'};')
        tensors.append(f'{{"{name}",tensor_{i},{array.size}}}')
    cpp.append('static const Tensor tensors[] = {'+','.join(tensors)+'};')
    cpp.append('const float* get(const char* name) { for(const auto& t:tensors) if(!strcmp(t.name,name)) return t.values; return nullptr; }\n}')
    (fw/'weights.h').write_text('\n'.join(header)+'\n',encoding='utf-8')
    (fw/'weights.cpp').write_text('\n'.join(cpp)+'\n',encoding='utf-8')
    # Compact decomposition table; supports both precomposed and combining tones.
    fold=[];tones={'\u0300':1,'\u0301':2,'\u0309':3,'\u0303':4,'\u0323':5}
    bases=set('aăâeêioôơuưy')
    for cp in range(0x1f00):
        ch=chr(cp);parts=unicodedata.normalize('NFD',ch.lower());tone=0;rest=[]
        for c in parts:
            if c in tones:tone=tones[c]
            else:rest.append(c)
        base=unicodedata.normalize('NFC',''.join(rest))
        if len(base)==1 and base in bases and (ch!=base or tone):fold.append((cp,ord(base),tone))
    lines=['#pragma once','struct Fold { unsigned cp,base; int tone; };','static const Fold FOLDS[] = {']
    lines += [f'{{{cp},{base},{tone}}},' for cp,base,tone in fold]
    lines += ['};']
    (fw/'unicode_fold.h').write_text('\n'.join(lines)+'\n')
    report={'source':'https://huggingface.co/ngocthien/tihon-tts','source_sha256':hashlib.sha256((ROOT/'upstream/model.safetensors').read_bytes()).hexdigest(),'voice':'ngochuyen','voice_id':0,'fp32_parameter_count':int(total),'weight_bytes':int(total*4),'tensor_shapes':counts,'license':'CC BY-NC 4.0; see upstream/NOTICE and upstream/README.md'}
    (ROOT/'model_info.json').write_text(json.dumps(report,indent=2))
    print('Exported',total*4,'weight bytes for Ngoc Huyen')


if __name__=='__main__':main()
