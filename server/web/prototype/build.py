import json,re,collections
I=json.load(open('day.json'))
OUT=re.compile(r'motion|sport|idræt|kampsport|gymnastik|svøm|fodbold|kursus|undervisning|gudstjeneste|biograf|dans$|yoga',re.I)
NOISE=re.compile(r'kursus|forløb|medlemskab|\bhold\b|holdet|træning|u\d{1,2}\b',re.I)
rows=[]
for e in I:
    if e['source']=='kultunaut' and (any(OUT.search(c) for c in e['categories']) or NOISE.search(e['title'])): continue
    if e['source']=='brugbyen' and (e['extra'].get('recurring') ): continue
    rows.append(e)
P={'kglteater':-1,'visitorservice':-1,'culturebox':-1,'hangaren':-1,'billetto':0,'teaterbilletter':1,'kulturkbh':2,'absalon':3,'kultunaut':4,'brugbyen':5}
norm=lambda s:re.sub(r'[^\wæøå]+',' ',(s or '').lower()).strip()
vn=lambda s:re.sub(r'^(kulturhuset|teatret) ','',norm(re.split(r',|\||\s-\s',s or '')[0]))
rows.sort(key=lambda e:P[e['source']])
ev=[]
for e in rows:
    for m in ev:
        a,b=norm(e['title']),norm(m['title']); x,y=vn(e['venue']),vn(m['venue'])
        if e['source']!=m['source'] and (a==b or (min(len(a),len(b))>5 and (a in b or b in a))) and (not x or not y or x in y or y in x) and (not e['time'] or not m['time'] or abs(int(e['time'][:2])*60+int(e['time'][3:])-int(m['time'][:2])*60-int(m['time'][3:]))<=30):
            for k in('venue','address','time','endTime','priceText','priceMin','priceMax','url'): m[k]=m[k] if m[k] is not None else e[k]
            m['extra'].setdefault('description',e['extra'].get('description')); m['src'].append(e['source']); break
    else: ev.append({**e,'src':[e['source']]})
print(len(I),len(rows),len(ev))
json.dump(ev,open('events.json','w'))
c=collections.Counter(vn(e['venue']) for e in ev); print(len(c),c.most_common(25))
print('no time',[(e['title'][:40],e['source']) for e in ev if not e['time']][:8])
print('sold out',[(e['title'][:40],e['source']) for e in ev if e['extra'].get('onSale') is False][:8])
print('markets',[(e['title'],e['venue'],e['address'],e['time'],e['endTime']) for e in ev if e['source']=='visitorservice'])
print('clubs',[(e['title'],e['venue'],e['time'],e['endTime']) for e in ev if e['source'] in('culturebox','hangaren')])
print('no venue',sum(not e['venue'] for e in ev),'desc',sum(bool(e['extra'].get('description')) for e in ev),'price',sum(e['priceMin'] is not None or bool(e['free']) for e in ev))
