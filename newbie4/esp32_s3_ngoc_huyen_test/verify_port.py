"""Compare native C++ tokenizer/acoustic/DSP with the reviewed Python source.
No ESP is flashed. Generated WAVs are from the actual portable C++ engine.
"""
from pathlib import Path
import ctypes as ct
import json
import subprocess
import sys
import wave
import unicodedata
from unittest.mock import patch
import numpy as np
import torch

ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT/'upstream'))
from tihon_tts.model import TiHonTTS,token_masks,Synthesizer
from tihon_tts.text import text_to_syllables,syllable_categories
from export_weights import load


def main():
    sys.stdout.reconfigure(encoding='utf-8');torch.set_num_threads(2)
    build=ROOT.parent/'.runtime/ngoc_huyen_port_check';build.mkdir(parents=True,exist_ok=True)
    wrapper=build/'wrapper.cpp'
    wrapper.write_text('''#include "tihon.h"
#include "synthesis.cpp"
#include <string.h>
extern "C" __declspec(dllexport) int native_text(const char* text,int16_t* ids){
 TiHon::Ids x;std::string error;if(!TiHon::tokenize(text,x,error))return -1;memcpy(ids,x.data(),x.size()*2);return x.size()/7;
}
extern "C" __declspec(dllexport) int native_head(const int16_t* ids,int n,float* out,int* durations){
 TiHon::Floats head;std::vector<int> dur;std::string error;
 if(!TiHon::acoustic(ids,n,head,dur,error))return -1;
 memcpy(out,head.data(),head.size()*4);memcpy(durations,dur.data(),dur.size()*sizeof(int));return head.size()/66;
}
extern "C" __declspec(dllexport) int native_audio(const float* head,int frames,float* out){
 TiHon::Floats h(head,head+frames*66),audio;std::string error;
 if(!TiHon::synthesize(h,audio,error))return -1;memcpy(out,audio.data(),audio.size()*4);return audio.size();
}
extern "C" __declspec(dllexport) void native_noise(float* out,int n){TiHon::Floats white(n);TiHon::fillNoise(white);memcpy(out,white.data(),n*4);}
''',encoding='utf-8')
    fw=ROOT/'ngoc_huyen';dll=build/'ngoc_huyen.dll';compiler=ROOT.parent/'.runtime/s3_tools/ziglang/zig.exe'
    subprocess.run([str(compiler),'c++','-shared','-O2','-std=c++11','-I'+str(fw),str(wrapper),str(fw/'acoustic.cpp'),str(fw/'weights.cpp'),str(fw/'text.cpp'),'-o',str(dll)],check=True)
    lib=ct.CDLL(str(dll));fp=ct.POINTER(ct.c_float);ip=ct.POINTER(ct.c_int16)
    lib.native_text.argtypes=[ct.c_char_p,ip];lib.native_head.argtypes=[ip,ct.c_int,fp,ct.POINTER(ct.c_int)]
    lib.native_audio.argtypes=[fp,ct.c_int,fp];lib.native_noise.argtypes=[fp,ct.c_int]
    cfg=json.loads((ROOT/'upstream/config.json').read_text(encoding='utf-8'));model=TiHonTTS(cfg)
    model.load_state_dict({k:torch.from_numpy(v) for k,v in load().items()});model.eval();model.set_postprocessing('ngochuyen')
    captured={}
    def capture(f0,voiced,logh,logn,generator=None):
        captured['head']=torch.cat([f0.unsqueeze(-1),voiced.unsqueeze(-1),logh,logn],dim=-1)[0].numpy().copy()
        return torch.zeros(1,(f0.shape[1]-1)*256)
    model.synth.forward=capture
    texts=['Xin ch\u00e0o. T\u00f4i c\u1ea3m \u01a1n b\u1ea1n.','B\u1ea1n t\u00ean g\u00ec?','B\u1ea1n kh\u1ecfe kh\u00f4ng?','T\u00f4i t\u00ean l\u00e0 Ng\u1ecdc Huy\u1ec1n.','T\u00f4i \u0103n c\u01a1m.','B\u1ea1n \u1edf \u0111\u00e2u?','Tuy\u1ec7t v\u1eddi!','T\u00f4i 20 tu\u1ed5i.','Xin ch\u00e0o!','H\u00f4m nay tr\u1eddi \u0111\u1eb9p.']
    text_cases=texts+['GI\u1ebeNG gi\u1eef g\u00ecn qu\u1ed1c qua qu\u1ef3nh','Xin cha\u0300o. To\u0302i ca\u0309m o\u031bn ba\u0323n.','ok wifi video youtube','T\u00f4i 005.','0123','abc xyz']
    for text in text_cases:
        expected=np.asarray(text_to_syllables(text),dtype=np.int16)
        out=np.zeros(32*7,np.int16);n=lib.native_text(text.encode(),out.ctypes.data_as(ip))
        assert n==len(expected) and np.array_equal(out[:n*7].reshape(-1,7),expected),(text,n,out[:max(n,0)*7],expected)
    rng=np.random.default_rng(42)
    for _ in range(1000):
        while True:
            onset=rng.choice(['','b','m','ph','v','t','th','đ','n','d','gi','r','x','s','ch','tr','nh','l','k','kh','ng','g','h','p','qu'])
            vowel=rng.choice(['a','ă','â','e','ê','i','y','o','ô','ơ','u','ư','iê','yê','ia','uô','ua','ươ','ưa','oa','oe','uy','uyê','oă','uâ','uê'])
            coda=rng.choice(['','m','n','ng','nh','p','t','c','ch','i','y','o','u'])
            tone=rng.choice(['','\u0300','\u0301','\u0309','\u0303','\u0323'])
            syllable=unicodedata.normalize('NFC',onset+vowel+tone+coda)
            if syllable_categories(syllable) is not None:break
        if rng.integers(2):syllable=syllable.upper()
        expected=np.asarray(text_to_syllables(syllable),dtype=np.int16)
        out=np.zeros(32*7,np.int16);n=lib.native_text(syllable.encode(),out.ctypes.data_as(ip))
        assert n==1 and np.array_equal(out[:7],expected[0]),(syllable,out[:7],expected)
    for bad in [b'\xff',b'9:30',b'20.5',b'-20',b'1000000000',('a '*33).encode()]:
        out=np.zeros(32*7,np.int16);assert lib.native_text(bad,out.ctypes.data_as(ip))==-1
    rows=[]
    for index,text in enumerate(texts):
        ids=np.asarray(text_to_syllables(text),dtype=np.int16)
        model(torch.tensor(ids.astype(np.int64))[None],'ngochuyen')
        expected=captured['head'];out=np.zeros(750*66,np.float32);dur=np.zeros(161,np.int32)
        frames=lib.native_head(ids.ctypes.data_as(ip),len(ids),out.ctypes.data_as(fp),dur.ctypes.data_as(ct.POINTER(ct.c_int)))
        assert frames==len(expected),(text,frames,len(expected))
        actual=out[:frames*66].reshape(frames,66);difference=np.abs(actual-expected)
        print(text,'frames',frames,'head max error',float(difference.max()),flush=True)
        # F0 is in Hz; the remaining heads are log amplitudes/voicing.
        assert np.max(difference[:,0])<.1 and np.max(difference[:,1:])<.01
        row={'text':text,'frames':frames,'f0_max_error_hz':float(difference[:,0].max()),'other_head_max_error':float(difference[:,1:].max())}
        if index<3:
            pcm=np.zeros((frames-1)*256,np.float32)
            count=lib.native_audio(actual.ctypes.data_as(fp),frames,pcm.ctypes.data_as(fp));assert count==len(pcm)
            white=np.zeros(count,np.float32);lib.native_noise(white.ctypes.data_as(fp),count)
            f0=torch.from_numpy(actual[:,0].copy())[None];voiced=torch.from_numpy(actual[:,1].copy())[None]
            lh=torch.from_numpy(actual[:,2:42].copy())[None];ln=torch.from_numpy(actual[:,42:].copy())[None]
            with patch('torch.randn',return_value=torch.from_numpy(white)[None]):
                reference=Synthesizer.forward(model.synth,f0,voiced,lh,ln)[0].detach().numpy().clip(-1,1)
            correlation=float(np.corrcoef(pcm,reference)[0,1]);rms=float(np.sqrt(np.mean((pcm-reference)**2)))
            print('DSP correlation',correlation,'RMS error',rms,flush=True)
            assert correlation>.995 and rms<.02
            row.update(dsp_correlation=correlation,dsp_rms_error=rms)
            output=ROOT/f'preview_cpp_{index+1}.wav'
            with wave.open(str(output),'wb') as f:
                f.setnchannels(1);f.setsampwidth(2);f.setframerate(24000);f.writeframes(np.rint(pcm*32767).astype('<i2').tobytes())
        rows.append(row)
    report={'scope':'Host C++ equivalence. S3 speed and listening not measured.','tokenizer_cases':len(text_cases)+1000,'rejected_invalid_input_cases':6,'acoustic_cases':rows,'voice':'ngochuyen'}
    (ROOT/'verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print('PASS native port equivalence',flush=True)


if __name__=='__main__':main()
