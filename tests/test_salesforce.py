import json
import unittest
import xml.etree.ElementTree as ET

from collect.common import ROOT

FOLDER = ROOT / "salesforce"
NS = {"m": "http://soap.sforce.com/2006/04/metadata"}


def read(path: str) -> ET.Element:
    return ET.parse(FOLDER / path).getroot()


def picklist(path: str) -> list[str]:
    return [v.text for v in read(path).iterfind(".//m:value/m:fullName", NS)]


class Salesforce(unittest.TestCase):
    def test_산업_묶음이_대시보드의_산업과_같다(self):
        industries = [i["id"] for i in json.loads((ROOT / "sources/industries.json").read_text("utf-8"))]
        self.assertEqual(picklist("objects/Account/fields/Industry_Group__c.field-meta.xml"), [*industries, "other"])

    def test_도달한_전형은_진행_중인_단계와_같다(self):
        stages = read("standardValueSets/OpportunityStage.standardValueSet-meta.xml").iterfind("m:standardValue", NS)
        ongoing = [s.findtext("m:fullName", "", NS) for s in stages if s.findtext("m:closed", "", NS) == "false"]
        self.assertEqual(picklist("objects/Opportunity/fields/Reached_Stage__c.field-meta.xml"), ongoing)

    def test_권한_집합이_필수가_아닌_필드를_모두_담는다(self):
        # 배포만 하면 관리자에게도 새 필드가 보이지 않습니다. 필수 필드는 권한을 따로 줄 수 없습니다.
        expected = set()
        for file in FOLDER.glob("objects/*/fields/*.xml"):
            field = ET.parse(file).getroot()
            if field.findtext("m:required", "false", NS) != "true":
                expected.add(f"{file.parts[-3]}.{field.findtext('m:fullName', '', NS)}")
        granted = read("permissionsets/Career_Compass.permissionset-meta.xml").iterfind(".//m:field", NS)
        self.assertEqual({f.text for f in granted}, expected)

    def test_파일_이름이_안의_이름과_같다(self):
        for file in FOLDER.glob("objects/*/*/*.xml"):
            self.assertEqual(file.name.split(".")[0], ET.parse(file).getroot().findtext("m:fullName", "", NS))


if __name__ == "__main__":
    unittest.main()
