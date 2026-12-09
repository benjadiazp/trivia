import re,html,sys
for f in sys.argv[1:]:
    s=open(f,encoding='utf8').read()
    seen=set()
    for m in re.finditer(r'nwtsty/2026/(\d+)',s):
        if m.group(1) in seen: continue
        seen.add(m.group(1))
        seg=s[max(0,m.start()-400):m.end()+400]
        t=html.unescape(re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',seg)))
        mm=re.search(r'Multimedia (.{0,80}?)(?: Notas| Referencias| Índices| Multimedia|$)',t)
        print(f, m.group(1), mm.group(1) if mm else '?')
