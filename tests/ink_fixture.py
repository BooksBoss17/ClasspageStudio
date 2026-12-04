"""Build two isolated classroom slides with saved ink, an eraser mask and ordinary objects."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from deck import blank, slide, element
from portable import offline
from store import Store
run=Path(sys.argv[1]).resolve()
run.mkdir(parents=True,exist_ok=True)
deck=blank("本页笔迹清除测试")
def saved(color):
    return element("ink",name="已保存的笔迹",x=170,y=120,w=216,h=16,size=8,color=color,
                   ink=dict(view=[0,0,216,16],points=[dict(x=8,y=8),dict(x=208,y=8)],masks=[]))
for i in (1,2):
    pg=slide("页"+str(i));pg["order"]=["caption","saved"]
    pg["elements"]={"caption":element("text",text="课件正文"+str(i)),"saved":saved(["#2255cc","#116644"][i-1])}
    if i==1:
        pg["elements"]["saved"]["ink"]["masks"]=[dict(width=3,points=[dict(x=90,y=8)],matrix=[1,0,0,1,0,0])]
        pg["steps"]=[dict(target=target,effect="appear",trigger="with",duration=0,delay=0) for target in ["caption","saved"]]
    deck["slides"]["p"+str(i)]=pg
deck["order"]=["p1","p2"]
store=Store(run/'source-library/studio.sqlite')
key=store.create(deck)
html=offline(store,key)
(run/'ink-fixture.html').write_text(html,encoding='utf8')
(run/'ink-fixture.htmlppt').write_text(html,encoding='utf8')
empty=blank("双页空白笔迹回归");empty["slides"]["p2"]=slide("第二页");empty["order"].append("p2")
(run/'blank-ink.html').write_text(offline(store,store.create(empty)),encoding='utf8')
