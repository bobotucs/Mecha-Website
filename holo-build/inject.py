# Re-runnable: rebuild cards.js, then `python holo-build/inject.py` to refresh the inlined script.
import re,sys,os
# UTF-8 explicitly: Windows' default codepage can't read the site's ’ and ▾ characters.
here=os.path.dirname(os.path.abspath(__file__))
p=os.path.join(here,'..','index.html'); s=open(p,encoding='utf-8').read()
js=open(os.path.join(here,'cards.js'),encoding='utf-8').read()
card=lambda role,name:f'<div class="holo" data-name="{name}" data-role="{role}"></div>'
old_c='<h3 class="lbl">Coaches</h3><div class="g2"><div class="slot person"></div><div class="slot person"></div></div>'
old_k='<h3 class="lbl">Captains</h3><div class="g2"><div class="slot person"></div><div class="slot person"></div></div>'
if old_c in s:
    s=s.replace(old_c,'<h3 class="lbl">Coaches</h3><div class="g2 holos">'+card('Coach','Coach name')*2+'</div>')
    s=s.replace(old_k,'<h3 class="lbl">Captains</h3><div class="g2 holos">'+card('Captain','Captain name')*2+'</div><p class="holo-hint">Move over a card to reveal its foil</p>')
css='''/* holographic team cards (WebGPU, from the vgpu holographic-card example) */
.holos{display:flex;flex-wrap:wrap;justify-content:center;gap:1.25rem}
.holo{position:relative;aspect-ratio:3/4;flex:0 1 340px;max-width:340px;will-change:transform;touch-action:pan-y}
.holo.tilting{z-index:2}
.holo>*{position:absolute;inset:0;width:100%;height:100%}
.holo-img{top:13.6%;left:15.87%;width:68.26%;height:72.8%;border-radius:4.3%/3%;box-shadow:6px 10px 24px rgba(0,0,0,.55)}
.holo-gl{touch-action:pan-y;opacity:0;transition:opacity .3s}
.holo.gl .holo-gl{opacity:1}.holo.gl .holo-img{opacity:0}
.holo-hint{margin:1.25rem 0 0;text-align:center;font:700 .72rem var(--mono);letter-spacing:.3em;text-transform:uppercase;color:var(--grey)}
'''
s=re.sub(r'/\* holographic team cards.*?\n(?=</style>)','',s,flags=re.S)
s=s.replace('</style>',css+'</style>',1)
s=re.sub(r'<!-- holo-cards:start -->.*?<!-- holo-cards:end -->\n','',s,flags=re.S)
s=s.replace('</body>','<!-- holo-cards:start -->\n<script>'+js+'</script>\n<!-- holo-cards:end -->\n</body>',1)
open(p,'w',encoding='utf-8',newline='\n').write(s)
print(s.count('class="holo"'), s.count('holo-cards:start'))
