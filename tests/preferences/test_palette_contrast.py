from pathlib import Path
import re, unittest

CSS=Path(__file__).resolve().parents[2]/'app/assets/css/space-ergonomics.css'
def luminance(c):
    a=[int(c[i:i+2],16)/255 for i in (0,2,4)]
    b=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in a]
    return sum(x*y for x,y in zip(b,(.2126,.7152,.0722)))
def contrast(a,b):
    l,h=sorted([luminance(a),luminance(b)]);return (h+.05)/(l+.05)
class PaletteContrast(unittest.TestCase):
    def test_pairs(self):
        blocks=re.findall(r'\.space-palette-preview\[data-palette="([^"]+)"\]\[data-preview-theme="([^"]+)"\]\s*\{([^}]+)\}',CSS.read_text())
        self.assertEqual(len(blocks),10)
        count=0; lowest=100
        for name,mode,block in blocks:
            if name=='classic': continue # illustrative current design, not a new palette
            p=dict(re.findall(r'--space-erg-([\w-]+): #([0-9a-f]{6});',block))
            for bg in ['nav','sidebar','bg','panel','raised','field','selection','hover']:
                for fg in ('text','muted','accent'):
                    r=contrast(p[fg],p[bg]); count+=1; lowest=min(lowest,r)
                    with self.subTest(palette=name,mode=mode,fg=fg,bg=bg): self.assertGreaterEqual(r,4.5)
            self.assertGreaterEqual(contrast(p['solid'],p['on-solid']),4.5)
            self.assertGreaterEqual(contrast(p['accent'],p['panel']),4.5)
            self.assertGreaterEqual(contrast(p['field-border'],p['field']),3)
        print(f'{count} пар текст/фон; минимум {lowest:.2f}:1; 8 пар кнопок и 8 пар границ проверены.')
if __name__=='__main__': unittest.main()
