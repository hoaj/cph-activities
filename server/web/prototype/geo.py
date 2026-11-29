import json,re,time,urllib.request,urllib.parse,os
ev=json.load(open('events.json')); cache=json.load(open('geo.json')) if os.path.exists('geo.json') else {}
def q(s):
    u='https://nominatim.openstreetmap.org/search?'+urllib.parse.urlencode({'q':s,'format':'json','limit':1,'viewbox':'12.45,55.74,12.74,55.61','bounded':1})
    r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'event-map-prototype'}),timeout=20); time.sleep(1.1)
    j=json.load(r); return [float(j[0]['lon']),float(j[0]['lat'])] if j else None
V=[]
for e in ev:
    v=e['venue']
    if v and v not in [x[0] for x in V]: V.append((v,e['address']))
t=time.time()
for v,a in V:
    if v in cache: continue
    if time.time()-t>270: print('more'); break
    try:
        g=None
        if a and re.search(r'\d',a): g=q(re.sub(r',? *\d{4}.*','',a.split(',')[0] if re.search(r'\d',a.split(',')[0]) else a))
        cache[v]=g or q(re.split(r',|\|| - ',v)[0])
    except Exception as x: print(v,x)
    json.dump(cache,open('geo.json','w'))
print(len(V),len(cache),sum(1 for x in cache.values() if x)); print([v for v in cache if not cache[v]])
