# Appends the labels of the re-organised Add Asset form (components/LocalAddAssetForm.js) to labels-overrides.py and labels-hindi.py.
# English text is taken from the T("KEY", "English") calls in the component (addasset-labels-en.json, extracted by hand-run script).
import json, re, io
root = r'D:\SAAVI\Asset Management\runtime\seed'
en = json.load(open(root + r'\addasset-labels-en.json', encoding='utf-8'))
HI = {
 'AST_F_MANDATORY_NOTE_PRE': 'जिन फ़ील्ड पर', 'AST_F_MANDATORY_NOTE_POST': 'का चिह्न है, वे भरना अनिवार्य हैं।',
 'AST_F_OPTIONAL': 'वैकल्पिक', 'AST_F_SELECT': 'चुनें',
 'AST_F_S1': 'बुनियादी जानकारी', 'AST_F_S2': 'स्थान का विवरण', 'AST_F_S3': 'अधिग्रहण का विवरण', 'AST_F_S4': 'वित्तीय विवरण',
 'AST_F_S5': 'भौतिक विशेषताएँ', 'AST_F_S6': 'रखरखाव की जानकारी', 'AST_F_S7': 'दस्तावेज़ और चित्र', 'AST_F_S8': 'समीक्षा और जमा करना',
 'AST_F_SUB1': 'संपत्ति का नाम, प्रकार और उसका स्वामित्व रखने वाला विभाग बताइए।', 'AST_F_SUB2': 'संपत्ति कहाँ स्थित है, बताइए।',
 'AST_F_SUB3': 'नगर निगम को यह संपत्ति कैसे और कब मिली?', 'AST_F_SUB4': 'संपत्ति की लागत और मूल्य। पहले भरी गई लागत यहाँ अपने-आप दिखती है।',
 'AST_F_SUB5': 'चुने गए संपत्ति प्रकार के अनुसार विवरण।', 'AST_F_SUB6': 'वर्तमान स्थिति और रखरखाव की समय-सारणी।',
 'AST_F_SUB7': 'बिल, फ़ोटो और अन्य कागज़ात अपलोड कीजिए। PDF, JPG या PNG, प्रत्येक अधिकतम 5 MB।',
 'AST_F_SUB8': 'नीचे सब कुछ जाँच लीजिए। बदलाव के लिए “संपादित करें” दबाइए, फिर अनुमोदन के लिए जमा कीजिए।',
 'AST_F_NAME': 'संपत्ति का नाम', 'AST_F_NAME_HINT': 'एक छोटा, पहचाने जाने योग्य नाम, जैसे “रोड रोलर 8 टन” या “ज़ोनल कार्यालय भवन”।',
 'AST_F_CATEGORY': 'संपत्ति श्रेणी', 'AST_F_CATEGORY_HINT': 'संपत्ति का मुख्य प्रकार।', 'AST_F_SUBCATEGORY': 'संपत्ति उप-श्रेणी',
 'AST_F_SUB_FIRST': 'पहले संपत्ति श्रेणी चुनें।', 'AST_F_DEPT': 'विभाग', 'AST_F_DEPT_HINT': 'वह विभाग जो इस संपत्ति का स्वामी या उपयोगकर्ता है।',
 'AST_F_FY': 'वित्तीय वर्ष', 'AST_F_FY_HINT': 'वर्तमान वित्तीय वर्ष भरा गया है। संपत्ति किसी अन्य वर्ष की हो तभी बदलें।',
 'AST_F_ASSETID': 'संपत्ति आईडी', 'AST_F_ASSETID_HINT': 'सिस्टम द्वारा अपने-आप बनाई जाती है। इसे बदला नहीं जा सकता।', 'AST_F_ID_PENDING': 'बन रही है…',
 'AST_F_DESC': 'संपत्ति का विवरण', 'AST_F_DESC_HINT': 'संपत्ति पहचानने में मदद करने वाली बातें (मॉडल, आकार, रंग, उपयोग)।',
 'AST_F_CITY': 'शहर / नगर निगम', 'AST_F_CITY_HINT': 'आपका लॉगिन शहर। इसे बदला नहीं जा सकता।', 'AST_F_WARD': 'वार्ड', 'AST_F_LOCALITY': 'मोहल्ला / क्षेत्र',
 'AST_F_LOC_FIRST': 'पहले वार्ड चुनें।', 'AST_F_PIN': 'पिन कोड', 'AST_F_ADDR1': 'पता पंक्ति 1', 'AST_F_ADDR1_HINT': 'भवन, सड़क या पहचान-स्थल।', 'AST_F_ADDR2': 'पता पंक्ति 2',
 'AST_F_PLOT': 'प्लॉट / दरवाज़ा नंबर', 'AST_F_LAT': 'अक्षांश', 'AST_F_LNG': 'देशांतर',
 'AST_F_GPS_NOTE': 'अक्षांश और देशांतर अनिवार्य नहीं हैं। पता हो तो दोनों भरें (जैसे मोबाइल मानचित्र से) या स्थान बटन का उपयोग करें।',
 'AST_F_USE_LOC': 'मेरा वर्तमान स्थान लें', 'AST_F_MAP_MARK': 'मानचित्र पर क्षेत्र चिह्नित करें', 'AST_F_MAP_EDIT': 'मानचित्र पर चिह्नित क्षेत्र संपादित करें',
 'AST_F_GEO_NA': 'इस ब्राउज़र में स्थान उपलब्ध नहीं है।', 'AST_F_GEO_FAIL': 'आपका स्थान नहीं पढ़ा जा सका। कृपया स्थान की अनुमति दें या मान स्वयं लिखें।',
 'AST_F_MODE': 'अधिग्रहण का तरीका', 'AST_F_MODE_HINT': 'नगर निगम को यह संपत्ति कैसे मिली?', 'AST_F_ACQ_DATE': 'अधिग्रहण की तिथि',
 'AST_F_ACQ_DATE_HINT': 'वह तिथि जब संपत्ति खरीदी गई, बनकर तैयार हुई, प्राप्त हुई या अपने अधीन ली गई।',
 'AST_F_ACQ_COST': 'अधिग्रहण लागत', 'AST_F_ACQ_COST_HELP': 'संपत्ति को उपयोग योग्य बनाने तक का कुल खर्च, परिवहन और स्थापना सहित। इसे एक ही बार भरना है; वित्तीय विवरण में भी यही प्रयोग होता है।',
 'AST_F_NOCOST': 'दान या उपहार में मिली संपत्ति पर कोई लागत लागू नहीं होती। इसे ₹ 0 दर्ज किया जाता है।', 'AST_F_SOURCE': 'वित्त का स्रोत',
 'AST_F_SOURCE_HINT': 'पैसा कहाँ से आया? यदि कोई खर्च नहीं हुआ तो “लागू नहीं” चुनें।', 'AST_F_PO': 'खरीद / कार्य आदेश संख्या', 'AST_F_VENDOR': 'विक्रेता / ठेकेदार का नाम',
 'AST_F_INV': 'बिल संख्या', 'AST_F_INV_DATE': 'बिल की तिथि', 'AST_F_ORIG_COST': 'मूल / अधिग्रहण लागत', 'AST_F_ORIG_HINT': 'अधिग्रहण विवरण से भरी गई। बदलने के लिए चरण 3 में जाएँ।',
 'AST_F_BOOK': 'वर्तमान बही मूल्य', 'AST_F_BOOK_HELP': 'आज आपके खातों में दर्ज मूल्य। खाली छोड़ने पर यह अधिग्रहण लागत के बराबर रहता है।', 'AST_F_SAME_AS_COST': 'अधिग्रहण लागत के बराबर',
 'AST_F_MARKET': 'बाज़ार मूल्य', 'AST_F_MARKET_HELP': 'यदि पता हो तो आज संपत्ति बेचने पर मिलने वाली कीमत।', 'AST_F_CIRCLE': 'सर्कल रेट (सरकारी दर)',
 'AST_F_CIRCLE_HELP': 'भूमि या भवन की सरकार द्वारा अधिसूचित दर, यदि पता हो।', 'AST_F_DEPRATE': 'मूल्यह्रास दर (%)', 'AST_F_DEPRATE_HINT': 'संपत्ति श्रेणी से अपने-आप तय होती है। यह निश्चित नियम है, यहाँ बदली नहीं जा सकती।',
 'AST_F_DEPMETHOD': 'मूल्यह्रास की विधि', 'AST_F_DEPMETHOD_HINT': 'हर साल मूल्य कैसे घटता है। श्रेणी से भरा गया है; निर्देश होने पर ही बदलें।',
 'AST_F_LIFE': 'उपयोगी आयु (वर्ष)', 'AST_F_LIFE_HINT': 'संपत्ति से कितने वर्ष चलने की अपेक्षा है।', 'AST_F_YEARS': 'वर्ष',
 'AST_F_PHYS_FIRST': 'लागू होने वाले विवरण देखने के लिए चरण 1 में संपत्ति श्रेणी चुनें।', 'AST_F_PHYS_NONE': 'इस प्रकार की संपत्ति के लिए अतिरिक्त भौतिक विवरण आवश्यक नहीं हैं। आगे बढ़ सकते हैं।',
 'AST_F_PHYS_NONE_SHORT': 'इस संपत्ति प्रकार के लिए अतिरिक्त भौतिक विवरण नहीं',
 'AST_F_COND': 'संपत्ति की वर्तमान स्थिति', 'AST_F_COND_HINT': 'संपत्ति अभी किस हालत में है?', 'AST_F_COND_GOOD': 'अच्छी', 'AST_F_COND_FAIR': 'ठीक-ठाक', 'AST_F_COND_POOR': 'खराब',
 'AST_F_COND_REPAIR': 'मरम्मत में', 'AST_F_COND_NOTWORKING': 'चालू नहीं',
 'AST_F_FREQ': 'रखरखाव की आवृत्ति', 'AST_F_FREQ_HINT': 'कितने अंतराल पर सर्विस या निरीक्षण होना चाहिए।', 'AST_F_LASTM': 'अंतिम रखरखाव की तिथि', 'AST_F_NEXTM': 'अगले रखरखाव की तिथि', 'AST_F_REMARKS': 'रखरखाव संबंधी टिप्पणी',
 'AST_F_DOC_PHOTO_HINT': 'अनुशंसित। स्थान चालू रखकर खींचा गया फ़ोटो संपत्ति की जगह भी दर्ज करता है।', 'AST_F_DOC_INVOICE_HINT': 'खरीदी गई संपत्ति के लिए आवश्यक: विक्रेता का बिल या चालान।',
 'AST_F_DOC_WORK_HINT': 'कार्य आदेश, या निर्मित संपत्ति के लिए पूर्णता प्रमाणपत्र।', 'AST_F_DOC_OWN_HINT': 'बिक्री विलेख, उपहार विलेख, हस्तांतरण आदेश या पट्टा समझौता।', 'AST_F_DOC_OTHER_HINT': 'इस रिकॉर्ड का समर्थन करने वाला कोई भी अन्य कागज़।',
 'AST_F_FILE': 'अपलोड की गई फ़ाइल', 'AST_F_REMOVE': 'हटाएँ', 'AST_F_UPLOADING': 'अपलोड हो रहा है…', 'AST_F_ADD_MORE': 'एक और फ़ाइल जोड़ें', 'AST_F_CHOOSE': 'फ़ाइल चुनें', 'AST_F_NOFILE': 'कोई फ़ाइल अपलोड नहीं हुई',
 'AST_F_ERR_FILETYPE': 'केवल PDF, JPG या PNG फ़ाइलें अपलोड की जा सकती हैं।', 'CS_MAXIMUM_UPLOAD_SIZE_EXCEEDED': 'फ़ाइल 5 MB से बड़ी है।', 'CS_FILE_UPLOAD_ERROR': 'फ़ाइल अपलोड नहीं हो सकी।',
 'AST_F_ERR_REQUIRED': 'यह फ़ील्ड अनिवार्य है।', 'AST_F_ERR_NAME_SHORT': 'कम से कम 3 अक्षर लिखें।', 'AST_F_ERR_TEXT': 'केवल अक्षर, अंक, स्पेस और , . - / & ( ) # का प्रयोग करें।',
 'AST_F_ERR_ID_WAIT': 'संपत्ति आईडी अभी बन रही है। कृपया थोड़ी देर प्रतीक्षा करें।', 'AST_F_ERR_MAX500': 'अधिकतम 500 अक्षर लिखें।', 'AST_F_ERR_MAX200': 'अधिकतम 200 अक्षर लिखें।', 'AST_F_ERR_MAX50': 'अधिकतम 50 अक्षर लिखें।',
 'AST_F_ERR_PIN': 'सही 6 अंकों का पिन कोड लिखें।', 'AST_F_ERR_LAT': 'अक्षांश -90 से 90 के बीच की संख्या होना चाहिए।', 'AST_F_ERR_LNG': 'देशांतर -180 से 180 के बीच की संख्या होना चाहिए।',
 'AST_F_ERR_LATLNG': 'अक्षांश और देशांतर दोनों भरें, या दोनों खाली छोड़ें।', 'AST_F_ERR_FUTURE': 'तिथि भविष्य की नहीं हो सकती।', 'AST_F_ERR_POS': 'शून्य से अधिक राशि लिखें।',
 'AST_F_ERR_ALNUM': 'केवल अक्षर, अंक, / और - का प्रयोग करें।', 'AST_F_ERR_NUM': 'सही राशि लिखें।', 'AST_F_ERR_PCT': '0 से 100 के बीच प्रतिशत लिखें।', 'AST_F_ERR_LIFE': 'वर्षों की पूर्ण संख्या लिखें (1 से 200)।',
 'AST_F_ERR_NONNEG': 'शून्य या उससे अधिक संख्या लिखें।', 'AST_F_ERR_YEAR': 'सही 4 अंकों का वर्ष लिखें।', 'AST_F_ERR_NEXT': 'अगली तिथि अंतिम रखरखाव तिथि से पहले की नहीं हो सकती।', 'AST_F_ERR_DOC': 'कृपया यह दस्तावेज़ अपलोड करें।',
 'AST_F_WAIT_UPLOAD': 'कृपया अपलोड पूरा होने तक प्रतीक्षा करें।', 'AST_F_FIX_ERRORS': 'कृपया चिह्नित फ़ील्ड सुधारें।', 'AST_F_DRAFT_SAVED': 'मसौदा इस कंप्यूटर पर सहेजा गया।', 'AST_F_DRAFT_FAIL': 'मसौदा सहेजा नहीं जा सका।',
 'AST_F_SUBMIT_FAIL': 'संपत्ति जमा नहीं हो सकी। कृपया पुनः प्रयास करें।', 'AST_F_ISSUES': 'जमा करने से पहले इन्हें ठीक करें:', 'AST_F_ALLGOOD': 'आवश्यक सब कुछ भरा गया है। सारांश जाँचकर जमा करें।', 'AST_F_EDIT': 'संपादित करें',
 'AST_F_SUBMIT_NOTE': 'जमा करने पर संपत्ति सत्यापनकर्ता और फिर अनुमोदक के पास जाती है। उनके पास रहते समय आप इसे बदल नहीं सकते।', 'AST_F_DRAFT_FOUND': 'इस कंप्यूटर पर सहेजा हुआ मसौदा मिला', 'AST_F_RESTORE': 'मसौदा वापस लाएँ', 'AST_F_DISCARD': 'हटाएँ',
 'AST_F_BACK': 'पीछे', 'AST_F_DRAFT_TIP': 'केवल इसी कंप्यूटर के ब्राउज़र में सहेजा जाता है; सर्वर पर नहीं भेजा जाता।', 'AST_F_SAVE_DRAFT': 'मसौदा सहेजें', 'AST_F_REVIEW': 'समीक्षा', 'AST_F_NEXT': 'आगे', 'AST_F_SUBMIT': 'अनुमोदन के लिए जमा करें', 'AST_F_SUBMITTING': 'जमा हो रहा है…',
 'OWNER_WORKORDER': 'कार्य आदेश / पूर्णता प्रमाणपत्र', 'OWNER_OWNERSHIPDOC': 'स्वामित्व / हस्तांतरण दस्तावेज़',
}
EN_EXTRA = {'OWNER_WORKORDER': 'Work Order / Completion Certificate', 'OWNER_OWNERSHIPDOC': 'Ownership / Transfer Document',
            'OWNER_ANYSUPPORTINGDOCUMENT': 'Other Supporting Documents', 'OWNER_ASSETPHOTO': 'Asset Photograph', 'OWNER_RECIEPTPHOTO': 'Purchase Invoice / Bill'}
HI_EXTRA = {'OWNER_ANYSUPPORTINGDOCUMENT': 'अन्य सहायक दस्तावेज़', 'OWNER_ASSETPHOTO': 'संपत्ति का फ़ोटो', 'OWNER_RECIEPTPHOTO': 'खरीद का बिल / चालान'}
allen = dict(en); allen.update(EN_EXTRA)
allhi = dict(HI); allhi.update(HI_EXTRA)
miss = [k for k in en if k not in allhi]
print('missing hindi:', miss)
def app(path, name, d):
    with io.open(path, 'a', encoding='utf-8') as f:
        f.write('\n\n# --- re-organised Add Asset form (generated by mk-addasset-labels.py) ---\n' + name + '.update(' + json.dumps(d, ensure_ascii=False, indent=1) + ')\n')
app(root + r'\labels-overrides.py', 'OVERRIDES', allen)
app(root + r'\labels-hindi.py', 'HINDI', {k: v for k, v in allhi.items()})
print('appended', len(allen), len(allhi))
