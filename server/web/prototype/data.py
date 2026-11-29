import json,re,base64,glob,os,sys
M=sys.argv[1]
ev=json.load(open('events.json')); geo=json.load(open('geo.json'))
areas=json.load(open(M+'/data/areas.geojson'))['features']
FIX={'Gamle Scene':[12.5861,55.6797],'Det Kongelige Bibliotek/Den Sorte Diamant':[12.5826,55.6733],'Kulturhuset BRØK':[12.5006,55.7045],'Teater Får302':[12.5790,55.6790]}
def inr(x,y,r):
    c=False;j=len(r)-1
    for i in range(len(r)):
        (a,b),(p,q)=r[i],r[j]
        if (b>y)!=(q>y) and x<(p-a)*(y-b)/(q-b)+a:c=not c
        j=i
    return c
def area(pt):
    for f in areas:
        g=f['geometry']
        for p in (g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]):
            if sum(inr(*pt,r) for r in p)%2:return f['properties']['id']
mins=lambda t:int(t[:2])*60+int(t[3:])
places={};out=[]
for n,e in enumerate(ev):
    v=e['venue']; pt=FIX.get(v) or geo.get(v) if v else None
    key='%.4f,%.4f'%tuple(pt) if pt else 'v:'+(v or '%d'%n)
    nm=re.split(r',|\|',v)[0].strip() if v else None
    p=places.setdefault(key,{'id':len(places),'name':nm,'point':pt,'area':area(pt) if pt else None,'address':e['address']})
    if nm and (not p['name'] or len(nm)<len(p['name'])): p['name']=nm
    dur=((mins(e['endTime'])-mins(e['time']))%1440) if e['time'] and e['endTime'] else 0
    oh=e['source']=='visitorservice' or (dur>=240 and e['source'] not in('teaterbilletter','kglteater'))
    price='gratis' if e['free'] else (e['priceText'] if e['priceText'] and re.search(r'\d',e['priceText']) else None)
    out.append({'id':n,'t':e['time'],'end':e['endTime'],'open':oh,'title':e['title'].strip(),'p':p['id'],'price':price,'sold':e['extra'].get('onSale') is False,'d':e['extra'].get('description') or None,'src':list(dict.fromkeys(e['src'])),'url':e['url']})
    for t in (e.get('times') or [])[1:]: out.append({**out[-1],'id':10000+len(out),'t':t,'end':None,'open':False})
open('events.json.out','w').write('[\n'+',\n'.join(json.dumps(x,ensure_ascii=False) for x in out)+'\n]\n')
b=lambda f:base64.b64encode(open(f,'rb').read()).decode()
A={'tiles':b('t14.pmtiles')}
for font in ['Noto Sans Regular','Noto Sans Medium','Noto Sans Italic']:
    for r in ['0-255','256-511','8192-8447']: A['fonts/%s/%s.pbf'%(font,r)]=b('%s/map/fonts/%s/%s.pbf'%(M,font,r))
for f in ['white','light']:
    for x in ['.json','.png','@2x.json','@2x.png']: A['sprites/'+f+x]=b(M+'/map/sprites/'+f+x)
json.dump({'assets':A,'styles':json.load(open('styles.json')),'areas':json.load(open(M+'/data/areas-simple.geojson')),'places':sorted(places.values(),key=lambda p:p['id'])},open('map.json','w'),ensure_ascii=False)
print(len(out),len(places),sum(bool(p['point']) for p in places.values()),sum(bool(p['area']) for p in places.values()),'open',sum(e['open'] for e in out),'sold',sum(e['sold'] for e in out),'notime',sum(not e['t'] for e in out),os.path.getsize('map.json'))
