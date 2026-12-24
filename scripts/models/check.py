import sys,json,struct,numpy as np
for f in sys.argv[1:]:
    b=open(f,'rb').read(); n=struct.unpack('<I',b[4:8])[0]; h=json.loads(b[8:8+n]); B=8+n; lo,hi=np.array(h['min']),np.array(h['max'])
    for L in h['lods']:
        V=L['vertices']; P=np.frombuffer(b,np.uint16,V*4,B+L['position']).reshape(-1,4)[:,:3]/65535*(hi-lo)+lo; N=np.frombuffer(b,np.int8,V*4,B+L['normal']).reshape(-1,4)[:,:3]/127; I=np.frombuffer(b,np.uint32 if L['wide'] else np.uint16,L['indices'],B+L['index']).reshape(-1,3); g=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]); d=(g*N[I].mean(1)).sum(1); bad=d<0; U=np.frombuffer(b,np.uint16,V*2,B+L['uv']).reshape(-1,2)/65535; e=U[I]; a=((e[:,1]-e[:,0])[:,0]*(e[:,2]-e[:,0])[:,1]-(e[:,1]-e[:,0])[:,1]*(e[:,2]-e[:,0])[:,0]); print(f.split('/')[-1],'flipped',bad.sum(),'of',len(I),'where y',P[I[bad]].mean((0,1)).round(2) if bad.any() else '','uvmirror',(a>0).sum(),(a<0).sum(),'|N|',np.linalg.norm(N,axis=1).min().round(2))
