import sys
import unittest
import tempfile
from zipfile import ZipFile
from pathlib import Path
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from equations import NS, input_for_omml, normalize_object, office_math


class OfficeMathTests(unittest.TestCase):
    def test_pptx_equation_keeps_office_structure(self):
        from deck import blank, add_element, element
        from pptx_media import attach
        doc = blank("测试")
        add_element(doc["slides"]["p1"],element("image"),"s1-7")
        math = office_math("a/b")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"test.pptx"
            with ZipFile(path,"w") as archive:
                archive.writestr("ppt/presentation.xml", '<p xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sldIdLst><sldId r:id="first"/></sldIdLst></p>')
                archive.writestr("ppt/_rels/presentation.xml.rels", '<Relationships><Relationship Id="first" Target="slides/slide1.xml"/></Relationships>')
                archive.writestr("ppt/slides/slide1.xml", '<slide xmlns="http://schemas.openxmlformats.org/presentationml/2006/main"><spTree><sp><nvSpPr><cNvPr id="7"/></nvSpPr><txBody>'+math+'</txBody></sp></spTree></slide>')
            attach(None,doc,path)
        obj = doc["slides"]["p1"]["elements"]["s1-7"]
        self.assertEqual(obj["type"],"formula")
        self.assertEqual(obj["text"],r"\frac{a}{b}")
        self.assertIn("<m:f>",obj["omml"])

    def test_fraction_structures(self):
        for source, count in [(r"\frac{1}{2}",1), ("v=(a+b)/(c+d)",1), ("(a/b)/(c/d)",3),
                              ("<math><mfrac><mn>1</mn><msup><mi>x</mi><mn>2</mn></msup></mfrac></math>",1)]:
            with self.subTest(source=source):
                root = ET.fromstring(office_math(source))
                self.assertEqual(root.tag, f"{{{NS}}}oMath")
                fractions = root.findall(".//m:f", {"m":NS})
                self.assertEqual(len(fractions),count)
                for f in fractions:
                    self.assertTrue(all(len(f.find(f"{{{NS}}}{name}")) > 0 for name in ("num","den")))

    def test_native_math_is_preserved_until_text_is_edited(self):
        native = office_math("1.5/-2")
        root = ET.fromstring(native)
        self.assertEqual(input_for_omml(root),r"\frac{1.5}{-2}")
        obj = {"type":"formula", "text":"旧版预览", "omml":native}
        normalize_object(obj)
        self.assertEqual(obj["omml"],native)
        updated = {**obj,"text":"3/4"}
        normalize_object(updated,obj)
        self.assertEqual(updated["omml"],office_math("3/4"))
