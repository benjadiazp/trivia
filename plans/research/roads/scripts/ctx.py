import sys,glob,re
title,pat=sys.argv[1],sys.argv[2]
for f in glob.glob('*.txt'):
    s=open(f,encoding='utf8').read()
    if not s.startswith(title): continue
    for m in re.finditer(pat,s,re.I):
        print('['+title+']',s[max(0,m.start()-500):m.end()+700].replace('\n',' '));print()
