"""Client launch form (/onboarding/): one guided form where the Aquoral Canada owners send everything needed to
open the Shopify store (business, ownership, payouts, pricing, fulfilment, shipping, policies).

Private, English only, not in the site nav, noindex. Submissions go to Netlify Forms (form name "launch-info").
Netlify only keeps fields that exist in the deployed HTML, so every field (including owners 1-4) is written here
statically; JavaScript only shows, hides, saves a local draft and submits.

Called from build.py: build_onboarding(DIST).
"""
import html

FORM = 'launch-info'
E = lambda s: html.escape(s, quote=True)

def owner_fields(n):
    p = f'owner{n}_'
    return [
        ('h', f'Person {n}'),
        (p + 'name', 'Full legal name', 'text', 'As on their photo ID.', {'autocomplete': 'off'}),
        (p + 'title', 'Job title', 'text', 'For example: President, Director, CEO.', {}),
        (p + 'ownership', 'Ownership %', 'number', 'Enter 0 if they don\'t own shares.', {'min': '0', 'max': '100', 'step': '0.01', 'inputmode': 'decimal'}),
        (p + 'roles', 'Role in the company', 'checks', '', {'options': ['Director', 'Officer / executive', 'Shareholder (25% or more)']}),
        (p + 'dob', 'Date of birth', 'date', '', {}),
        (p + 'email', 'Email', 'email', '', {}),
        (p + 'phone', 'Phone', 'tel', '', {}),
        (p + 'address', 'Home address', 'textarea', 'Street, city, province, postal code. Must be in Canada for the account representative.', {'rows': '2'}),
    ]

STEPS = [
  {'id': 'contact', 'title': 'About you', 'intro': 'Who is filling this in, so I know who to follow up with.', 'fields': [
    ('contact_name', 'Your name', 'text', '', {'required': '', 'autocomplete': 'name'}),
    ('contact_email', 'Your email', 'email', 'I\'ll send a copy of next steps here.', {'required': '', 'autocomplete': 'email'}),
    ('contact_phone', 'Your phone', 'tel', '', {'autocomplete': 'tel'}),
    ('contact_role', 'Your role', 'text', 'For example: Owner, Director.', {}),
    ('setup_choice', 'How would you like to finish the Shopify setup?', 'radio', 'Either way, please answer the questions here: pricing, fulfilment and shipping are decisions only you can make.', {'options': ['Dapo enters everything in Shopify for us', 'We\'ll enter our business, tax and bank details in Shopify ourselves']}),
  ]},
  {'id': 'business', 'title': 'Business & tax', 'intro': 'The company that sells Aquoral in Canada. Shopify checks these against the government registry, so copy them exactly.', 'fields': [
    ('legal_name', 'Legal company name', 'text', 'Exactly as registered, including Inc., Ltd. or Corp.', {}),
    ('store_name', 'Store name customers see', 'text', 'Shown on checkout, receipts and emails. For example: Aquoral Canada.', {'placeholder': 'Aquoral Canada'}),
    ('business_type', 'Business type', 'radio', '', {'options': ['Corporation', 'Sole proprietorship (registered)', 'Partnership', 'Not sure']}),
    ('incorporated_in', 'Registered with', 'select', 'Federal (Corporations Canada) or the province you incorporated in.', {'options': ['', 'Federal (Canada)', 'Ontario', 'Quebec', 'British Columbia', 'Alberta', 'Manitoba', 'Saskatchewan', 'Nova Scotia', 'New Brunswick', 'Newfoundland and Labrador', 'Prince Edward Island', 'Other']}),
    ('business_number', 'Business Number (BN)', 'text', 'The 9-digit number from the CRA, or your Quebec NEQ.', {'inputmode': 'numeric', 'placeholder': '123456789'}),
    ('registered_address', 'Registered business address', 'textarea', 'The official address on the registry.', {'rows': '2'}),
    ('business_phone', 'Business phone', 'tel', '', {}),
    ('gst_hst', 'GST/HST number', 'text', 'Looks like 123456789 RT0001. Leave blank if not registered yet.', {'placeholder': '123456789 RT0001'}),
    ('qst', 'QST number (Quebec)', 'text', 'Only if registered in Quebec. Looks like 1234567890 TQ0001.', {}),
    ('pst', 'PST numbers (BC, SK, MB)', 'text', 'Only if registered.', {}),
    ('health_canada', 'Health Canada licence or product number', 'text', 'If one should appear on the site or labels (for example a medical device licence).', {}),
  ]},
  {'id': 'people', 'title': 'Owners & directors', 'intro': 'Shopify\'s banking partners need the real people behind the company: every director, and anyone who owns 25% or more. One of them becomes the account representative.', 'fields': [
    ('owner_count', 'How many people should be listed?', 'radio', 'Directors plus anyone who owns 25% or more.', {'options': ['1', '2', '3', '4']}),
    ('group:owner1',), *owner_fields(1), ('endgroup',),
    ('group:owner2',), *owner_fields(2), ('endgroup',),
    ('group:owner3',), *owner_fields(3), ('endgroup',),
    ('group:owner4',), *owner_fields(4), ('endgroup',),
    ('other_owners', 'Any other directors or owners not listed above', 'textarea', 'Name, role and ownership % for each. Include companies that own shares.', {'rows': '2'}),
    ('account_rep', 'Account representative', 'select', 'One person Shopify verifies with a quick selfie and photo ID check. Must be an owner or executive, 18+, living in Canada.', {'options': ['', 'Person 1', 'Person 2', 'Person 3', 'Person 4']}),
    ('store_owner_email', 'Who should own the Shopify account?', 'email', 'This person controls billing and payouts. I stay on as a collaborator to run the store.', {'placeholder': 'name@example.com'}),
  ]},
  {'id': 'payouts', 'title': 'Payments & payouts', 'intro': 'How customers pay and where the money lands. Card payments go through Shopify Payments.', 'fields': [
    ('statement_descriptor', 'Name on customers\' card statements', 'text', 'Up to 22 letters, so customers recognise the charge.', {'maxlength': '22', 'placeholder': 'AQUORAL CANADA'}),
    ('bank_method', 'Payout bank account', 'radio', 'A Canadian chequing account in CAD, in the company\'s name (savings accounts are not accepted). If you\'re entering it in Shopify yourselves, pick the second option and skip the numbers.', {'options': ['Enter it here', 'We\'ll enter it in Shopify ourselves']}),
    ('group:bank',),
    ('bank_holder', 'Account holder name', 'text', 'Must match the legal company name.', {'autocomplete': 'off'}),
    ('bank_name', 'Bank', 'text', 'For example: RBC, TD, Scotiabank.', {'autocomplete': 'off'}),
    ('bank_institution', 'Institution number', 'text', '3 digits. On a cheque it\'s the middle number.', {'inputmode': 'numeric', 'maxlength': '3', 'autocomplete': 'off', 'data-nosave': ''}),
    ('bank_transit', 'Transit number', 'text', '5 digits.', {'inputmode': 'numeric', 'maxlength': '5', 'autocomplete': 'off', 'data-nosave': ''}),
    ('bank_account', 'Account number', 'text', '7 to 12 digits.', {'inputmode': 'numeric', 'maxlength': '12', 'autocomplete': 'off', 'data-nosave': ''}),
    ('endgroup',),
    ('doc_registry', 'Company registry document (optional)', 'file', 'Articles of Incorporation, a Corporate Profile Report or a provincial profile. Shopify only asks if it can\'t verify you automatically, so this saves a step.', {'accept': '.pdf,.jpg,.jpeg,.png'}),
    ('rep_check_time', 'When can the account representative do the ID check?', 'text', 'About 5 minutes on their phone: a selfie with photo ID. Only they can do it, so we\'ll book a short call.', {'placeholder': 'For example: weekdays after 5 pm'}),
  ]},
  {'id': 'pricing', 'title': 'Pricing', 'intro': 'What customers pay. The site and Shopify are set to a temporary $85 for the two-pack.', 'fields': [
    ('price_twopack', 'Two-pack price (CAD, before tax)', 'number', 'Currently $85. Change it if needed.', {'min': '0', 'step': '0.01', 'inputmode': 'decimal', 'placeholder': '85.00'}),
    ('sell_single', 'Also sell a single canister?', 'radio', '', {'options': ['No, two-pack only', 'Yes']}),
    ('price_single', 'Single canister price (CAD)', 'number', 'Only if yes above.', {'min': '0', 'step': '0.01', 'inputmode': 'decimal'}),
    ('bulk_pricing', 'Launch, bulk or bundle pricing', 'textarea', 'For example: 3 two-packs for $230, or 10% off for launch week. Leave blank for none.', {'rows': '2'}),
    ('partner_discount', 'Standard discount for distribution partners', 'text', 'Each partner gets their own code. What should it usually be? We can change it per partner.', {'placeholder': 'For example: 10% off'}),
  ]},
  {'id': 'fulfilment', 'title': 'Fulfilment', 'intro': 'Who packs and ships each order. Every order arrives in the store\'s inbox and in Shopify.', 'fields': [
    ('packer', 'Who will pack orders?', 'radio', '', {'options': ['One of us', 'A staff member', 'A warehouse / 3PL', 'Not decided yet']}),
    ('threepl_name', 'Warehouse / 3PL name and contact', 'text', 'Most connect to Shopify with an app, so orders flow to them automatically.', {}),
    ('staff_accounts', 'Who needs a Shopify login?', 'textarea', 'Name and email for each person. Logins are free on your plan and can be limited to Orders only.', {'rows': '3'}),
    ('ship_from', 'Where is the stock kept? (ship-from address)', 'textarea', 'Shown on shipping labels and used for shipping rates.', {'rows': '2'}),
    ('stock_units', 'How many two-packs at launch?', 'number', 'So the store stops selling when you run out.', {'min': '0', 'inputmode': 'numeric'}),
    ('order_alerts', 'Who should get new-order alerts?', 'text', 'Orders already go to shop@aquoralspray.ca. Add anyone else.', {}),
  ]},
  {'id': 'shipping', 'title': 'Shipping', 'intro': 'The spray is labelled flammable, so it usually ships by ground. Please check with your carrier.', 'fields': [
    ('carrier', 'Carrier', 'radio', '', {'options': ['Canada Post', 'Purolator', 'UPS', 'Other / not sure']}),
    ('rate_type', 'How should shipping be charged?', 'radio', '', {'options': ['Flat rate', 'Free shipping', 'Free over an amount, flat rate below', 'Live carrier rates']}),
    ('flat_rate', 'Flat rate (CAD)', 'number', 'Currently set to $12.', {'min': '0', 'step': '0.01', 'inputmode': 'decimal', 'placeholder': '12.00'}),
    ('free_over', 'Free shipping over (CAD)', 'number', '', {'min': '0', 'step': '0.01', 'inputmode': 'decimal'}),
    ('express', 'Offer express shipping?', 'radio', 'Only if your carrier allows flammable items by express.', {'options': ['No, ground only', 'Yes', 'Checking with carrier']}),
    ('flammable_confirmed', 'Carrier\'s rules for flammable items', 'textarea', 'What did the carrier say? Any special label or service needed?', {'rows': '2'}),
    ('ship_regions', 'Ship to', 'radio', '', {'options': ['All of Canada', 'Some provinces only']}),
    ('ship_regions_note', 'Which provinces?', 'text', 'Only if some provinces only.', {}),
    ('package_size', 'Packed order weight and box size', 'text', 'For one two-pack. For example: 150 g, 15 × 10 × 5 cm.', {}),
  ]},
  {'id': 'policies', 'title': 'Policies & safety', 'intro': 'I\'ve drafted bilingual refund, shipping, privacy and terms pages. These answers fill them in.', 'fields': [
    ('return_window', 'Returns accepted within', 'radio', 'Unopened product only, for hygiene reasons.', {'options': ['14 days', '30 days', 'No returns (damaged or wrong items only)']}),
    ('return_shipping', 'Who pays return shipping?', 'radio', 'For change-of-mind returns. Damaged or wrong items are always on us.', {'options': ['Customer', 'We do']}),
    ('support_email', 'Customer support email', 'email', 'Shown on the site and receipts.', {'placeholder': 'shop@aquoralspray.ca'}),
    ('support_phone', 'Customer support phone', 'tel', '', {}),
    ('privacy_officer', 'Privacy contact (name and email)', 'text', 'Canadian privacy law asks for a named person customers can contact about their data.', {}),
    ('adverse_contact', 'Contact for side effects and product complaints', 'text', 'Phone and email in Canada. Shown on the Safety page.', {}),
    ('expiry', 'Shelf life: which expiry date is right?', 'radio', 'The sample carton shows two different dates.', {'options': ['02/2028', '02/2029', 'Not sure, will check']}),
    ('policy_review', 'Draft policies', 'radio', '', {'options': ['Send them to me to review', 'Use them as drafted']}),
  ]},
  {'id': 'review', 'title': 'Review & send', 'intro': 'Blank answers are fine. Send what you have now and come back to this page any time to send the rest.', 'fields': [
    ('notes', 'Anything else I should know?', 'textarea', 'Questions, changes, or anything that doesn\'t fit above.', {'rows': '4'}),
    ('consent', 'I confirm these details are correct and Rethink Reality may use them to set up and run the Aquoral Canada store.', 'consent', '', {}),
  ]},
]

def field(f):
    if f[0] == 'h': return f'<h3 class="ob-sub">{E(f[1])}</h3>'
    if f[0].startswith('group:'): return f'<div class="ob-group" data-group="{f[0][6:]}">'
    if f[0] == 'endgroup': return '</div>'
    name, label, kind, help_, attrs = f
    attrs = dict(attrs); opts = attrs.pop('options', None)
    a = ''.join(f' {k}' if v == '' else f' {k}="{E(v)}"' for k, v in attrs.items())
    hid = f'{name}-help'
    helpt = f'<p class="ob-help" id="{hid}">{E(help_)}</p>' if help_ else ''
    desc = f' aria-describedby="{hid}"' if help_ else ''
    req = ' <span class="ob-req" aria-hidden="true">*</span>' if 'required' in attrs else ''
    if kind in ('radio', 'checks'):
        t = 'radio' if kind == 'radio' else 'checkbox'
        nm = name if kind == 'radio' else name + '[]'
        items = ''.join(f'<label class="ob-chip"><input type="{t}" name="{nm}" value="{E(o)}"><span>{E(o)}</span></label>' for o in opts)
        return f'<fieldset class="ob-field" data-field="{name}"><legend>{E(label)}</legend>{helpt}<div class="ob-chips">{items}</div></fieldset>'
    if kind == 'consent':
        return f'<label class="ob-consent"><input type="checkbox" name="{name}" value="yes"><span>{E(label)}</span></label>'
    lab = f'<label for="{name}">{E(label)}{req}</label>'
    if kind == 'textarea': ctl = f'<textarea id="{name}" name="{name}"{a}{desc}></textarea>'
    elif kind == 'select': ctl = f'<select id="{name}" name="{name}"{desc}>' + ''.join(f'<option value="{E(o)}">{E(o) or "Choose…"}</option>' for o in opts) + '</select>'
    else: ctl = f'<input id="{name}" name="{name}" type="{kind}"{a}{desc}>'
    return f'<div class="ob-field" data-field="{name}">{lab}{helpt}{ctl}</div>'

def page():
    nav = ''.join(f'<li><button type="button" class="ob-tab" data-go="{i}" aria-label="Step {i+1}: {E(s["title"])}"><span class="ob-num">{i+1}</span><span class="ob-tt">{E(s["title"])}</span><span class="ob-count" data-count="{i}"></span></button></li>' for i, s in enumerate(STEPS))
    steps = ''
    for i, s in enumerate(STEPS):
        body = ''.join(field(f) for f in s['fields'])
        last = i == len(STEPS) - 1
        steps += f'''<section class="ob-step" data-step="{i}" aria-labelledby="st{i}"{'' if i == 0 else ' hidden'}>
<p class="ob-kicker">Step {i+1} of {len(STEPS)}</p><h2 id="st{i}" tabindex="-1">{E(s["title"])}</h2><p class="ob-intro">{E(s["intro"])}</p>
{'<div class="ob-summary" data-summary></div>' if last else ''}{body}
<div class="ob-actions">{'' if i == 0 else '<button type="button" class="ob-btn ob-ghost" data-prev>Back</button>'}{'<button type="submit" class="ob-btn ob-primary" data-submit>Send to Dapo</button>' if last else '<button type="button" class="ob-btn ob-primary" data-next>Next</button>'}</div>
</section>'''
    return TEMPLATE.replace('{{NAV}}', nav).replace('{{STEPS}}', steps).replace('{{FORM}}', FORM).replace('{{N}}', str(len(STEPS)))

TEMPLATE = r'''<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>Aquoral Canada · Store launch details</title>
<link rel="icon" href="../assets/img/favicon.ico">
<link rel="stylesheet" href="../assets/css/fonts.css">
<style>
:root{--blue:#044F7C;--blue-2:#0A6AA1;--pink:#E2188F;--pink-2:#DA1689;--ink:#0B2233;--muted:#56697A;--line:#D9E3EB;--bg:#F4F8FB;--card:#fff;--ok:#0E8A5F;--r:16px}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:Poppins,system-ui,sans-serif;color:var(--ink);background:var(--bg);line-height:1.5}
.ob-top{background:linear-gradient(135deg,#033A5C,#044F7C 55%,#0B6FA6);color:#fff;padding:28px 20px 80px}
.ob-top .in{max-width:980px;margin:0 auto}.ob-top img{height:34px;display:block;margin-bottom:22px}
.ob-top h1{font-size:clamp(24px,4vw,34px);line-height:1.15;margin:0 0 8px;font-weight:600}
.ob-top p{margin:0;max-width:640px;color:#D6E8F4;font-size:15px}
.ob-wrap{max-width:980px;margin:-56px auto 40px;padding:0 16px;display:grid;grid-template-columns:240px 1fr;gap:20px;align-items:start}
.ob-wrap>*{min-width:0}
.ob-side{position:sticky;top:16px;background:var(--card);border-radius:var(--r);padding:14px;box-shadow:0 6px 24px rgba(4,79,124,.08)}
.ob-bar{height:6px;border-radius:6px;background:var(--line);overflow:hidden;margin:4px 4px 12px}.ob-bar i{display:block;height:100%;width:0;background:var(--pink);transition:width .3s}
.ob-side ol{list-style:none;margin:0;padding:0}
.ob-tab{all:unset;box-sizing:border-box;display:flex;gap:10px;align-items:center;width:100%;padding:9px 8px;border-radius:10px;cursor:pointer;font-size:14px;color:var(--muted)}
.ob-tab:hover{background:var(--bg)}.ob-tab:focus-visible{outline:2px solid var(--blue)}
.ob-tab[aria-current=step]{background:#E8F1F7;color:var(--blue);font-weight:600}
.ob-num{flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:600;border:1.5px solid var(--line);background:#fff}
.ob-tab[aria-current=step] .ob-num{border-color:var(--blue);color:var(--blue)}
.ob-tab.done .ob-num{background:var(--pink);border-color:var(--pink);color:#fff}
.ob-tt{flex:1}.ob-count{font-size:11px;color:var(--muted);font-weight:400}
.ob-saved{font-size:12px;color:var(--muted);margin:10px 6px 2px}
form{background:var(--card);border-radius:var(--r);padding:28px clamp(18px,4vw,36px);box-shadow:0 6px 24px rgba(4,79,124,.08);min-width:0}
.ob-kicker{margin:0;color:var(--pink-2);font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}
h2{margin:4px 0 6px;font-size:24px;font-weight:600;outline:none}.ob-intro{margin:0 0 22px;color:var(--muted);font-size:15px}
.ob-sub{font-size:15px;margin:6px 0 12px;color:var(--blue)}
.ob-group{border:1px solid var(--line);border-radius:12px;padding:16px 16px 4px;margin:0 0 18px}
.ob-group[hidden]{display:none}
.ob-field{margin:0 0 18px;border:0;padding:0;min-width:0}
.ob-field label,.ob-field legend{display:block;font-weight:500;font-size:14px;margin:0 0 4px;padding:0}
.ob-help{margin:0 0 6px;font-size:13px;color:var(--muted)}
.ob-req{color:var(--pink-2)}
input[type=text],input[type=email],input[type=tel],input[type=number],input[type=date],select,textarea{width:100%;font:inherit;font-size:16px;color:var(--ink);background:#fff;border:1.5px solid var(--line);border-radius:10px;padding:11px 12px;min-height:46px}
textarea{resize:vertical}input:focus,select:focus,textarea:focus{outline:none;border-color:var(--blue);box-shadow:0 0 0 3px rgba(4,79,124,.15)}
input[type=file]{font:inherit;font-size:14px;max-width:100%}
.ob-chips{display:flex;flex-wrap:wrap;gap:8px}
.ob-chip{position:relative}.ob-chip input{position:absolute;opacity:0;inset:0;margin:0}
.ob-chip span{display:inline-block;padding:9px 14px;border:1.5px solid var(--line);border-radius:999px;font-size:14px;cursor:pointer;background:#fff;min-height:42px}
.ob-chip input:checked+span{border-color:var(--pink);background:#FDEBF5;color:#9C0F61;font-weight:500}
.ob-chip input:focus-visible+span{outline:2px solid var(--blue);outline-offset:2px}
.ob-consent{display:flex;gap:10px;align-items:flex-start;font-size:14px;margin:6px 0 18px}.ob-consent input{width:20px;height:20px;margin-top:2px;accent-color:var(--pink)}
.ob-actions{display:flex;justify-content:space-between;gap:12px;margin-top:26px;padding-top:18px;border-top:1px solid var(--line)}
.ob-actions :only-child{margin-left:auto}
.ob-btn{font:inherit;font-weight:600;font-size:15px;border-radius:999px;padding:12px 24px;min-height:46px;cursor:pointer;border:1.5px solid transparent}
.ob-primary{background:var(--pink-2);color:#fff}.ob-primary:hover{background:#C3127A}.ob-primary[disabled]{opacity:.6;cursor:wait}
.ob-ghost{background:#fff;border-color:var(--line);color:var(--ink)}
.ob-btn:focus-visible{outline:3px solid rgba(4,79,124,.4);outline-offset:2px}
.ob-summary{background:var(--bg);border-radius:12px;padding:14px 16px;margin:0 0 22px;font-size:14px}
.ob-summary ul{margin:6px 0 0;padding-left:18px}.ob-summary li{margin:2px 0}.ob-summary .ok{color:var(--ok)}
.ob-summary button{all:unset;color:var(--blue);text-decoration:underline;cursor:pointer}
.ob-err{background:#FDECEC;color:#8A1C1C;border-radius:10px;padding:10px 12px;font-size:14px;margin:0 0 14px}
.ob-done{text-align:center;padding:30px 10px}.ob-done h2{font-size:26px}.ob-done p{color:var(--muted);max-width:520px;margin:8px auto}
.ob-note{font-size:12px;color:var(--muted);margin:18px 0 0}
@media (max-width:760px){
 .ob-wrap{grid-template-columns:1fr;margin-top:-60px}
 .ob-side{position:sticky;top:0;z-index:5;border-radius:0 0 14px 14px;padding:10px 10px 6px;margin:0 -16px}
 .ob-side ol{display:flex;overflow-x:auto;gap:4px;scrollbar-width:none}.ob-side ol::-webkit-scrollbar{display:none}
 .ob-tab{width:auto;white-space:nowrap;padding:7px 10px}.ob-tab .ob-tt{display:none}.ob-tab[aria-current=step] .ob-tt{display:inline}.ob-count{display:none}
 .ob-saved{display:none}
}
</style>
</head>
<body>
<header class="ob-top"><div class="in">
<img src="../assets/img/logo/aquoral-logo-secondary-white.svg" alt="Aquoral">
<h1>Store launch details</h1>
<p>Everything needed to open the Aquoral Canada store, in one place. It takes about 15 minutes. Your answers save on this device as you go, so you can stop and come back. Send whatever you have; blanks are fine.</p>
</div></header>
<div class="ob-wrap">
<nav class="ob-side" aria-label="Form steps"><div class="ob-bar" aria-hidden="true"><i data-bar></i></div><ol>{{NAV}}</ol><p class="ob-saved" data-saved aria-live="polite"></p></nav>
<form name="{{FORM}}" method="POST" data-netlify="true" netlify-honeypot="company_website" enctype="multipart/form-data" action="/onboarding/#sent" novalidate>
<input type="hidden" name="form-name" value="{{FORM}}">
<p hidden><label>Leave empty <input name="company_website" tabindex="-1" autocomplete="off"></label></p>
<div class="ob-err" data-err role="alert" hidden></div>
{{STEPS}}
<section class="ob-done" data-done hidden tabindex="-1"><h2>Thank you, it's sent</h2><p>Dapo has your details and will follow up with anything missing and the next steps. If you skipped anything, you can come back to this page and send the rest at any time.</p><p><button type="button" class="ob-btn ob-ghost" data-again>Back to the form</button></p></section>
<p class="ob-note">Sent securely over HTTPS to Rethink Reality, who builds and runs the Aquoral Canada store. Bank numbers are never saved on this device.</p>
</form>
</div>
<script>
(()=>{
const f=document.querySelector('form'),steps=[...f.querySelectorAll('.ob-step')],tabs=[...document.querySelectorAll('.ob-tab')],N=steps.length,KEY='aq-launch-v1';
let cur=0;
const val=n=>{const els=f.elements[n];if(!els)return'';if(els instanceof RadioNodeList||els.length>1&&els[0]&&els[0].type){const c=[...els].filter(e=>e.checked).map(e=>e.value);return c.join(', ')}return els.type==='checkbox'?(els.checked?'yes':''):els.value.trim()};
// conditional groups
function cond(){
 const oc=+(val('owner_count')||1);
 for(let i=1;i<=4;i++){const g=f.querySelector(`[data-group=owner${i}]`);g.hidden=i>oc}
 if(/ourselves/.test(val('setup_choice'))&&!val('bank_method')){const r=[...f.elements.bank_method].find(e=>/ourselves/.test(e.value));if(r)r.checked=true}
 f.querySelector('[data-group=bank]').hidden=val('bank_method')!=='Enter it here';
 const show=(n,on)=>{const e=f.querySelector(`[data-field=${n}]`);if(e)e.hidden=!on};
 show('price_single',val('sell_single')==='Yes');
 show('threepl_name',val('packer')==='A warehouse / 3PL');
 const rt=val('rate_type');show('flat_rate',/Flat|below/.test(rt));show('free_over',/over/.test(rt));
 show('ship_regions_note',val('ship_regions')==='Some provinces only');
 const rep=f.elements.account_rep;[...rep.options].forEach((o,i)=>{if(i){o.hidden=i>oc;const nm=val(`owner${i}_name`);o.textContent=nm?`Person ${i}: ${nm}`:`Person ${i}`}});
}
// progress: a step counts a field as answered when it has a value
function fieldsIn(s){return[...s.querySelectorAll('[data-field]')].filter(d=>!d.hidden&&!d.closest('.ob-group[hidden]'))}
function answered(d){const n=d.dataset.field;const v=val(n)||val(n+'[]');if(d.querySelector('input[type=file]'))return d.querySelector('input[type=file]').files.length>0;return!!v}
function progress(){let tot=0,done=0;steps.forEach((s,i)=>{if(i===N-1)return;const fs=fieldsIn(s),a=fs.filter(answered).length;tot+=fs.length;done+=a;const t=tabs[i];t.classList.toggle('done',fs.length&&a===fs.length);t.querySelector('[data-count]').textContent=fs.length?`${a}/${fs.length}`:''});document.querySelector('[data-bar]').style.width=(tot?done/tot*100:0)+'%'}
function summary(){const box=f.querySelector('[data-summary]');let h='',miss=0;steps.forEach((s,i)=>{if(i===N-1)return;const fs=fieldsIn(s).filter(d=>!answered(d));miss+=fs.length;if(fs.length)h+=`<li><button type="button" data-go="${i}">${s.querySelector('h2').textContent}</button>: ${fs.length} left blank</li>`});box.innerHTML=miss?`<strong>${miss} questions left blank.</strong> That's fine, send now and finish later.<ul>${h}</ul>`:'<strong class="ok">Everything is filled in.</strong> Check the box below and send.'}
function go(i,focus=true){cur=Math.max(0,Math.min(N-1,i));steps.forEach((s,j)=>s.hidden=j!==cur);tabs.forEach((t,j)=>j===cur?t.setAttribute('aria-current','step'):t.removeAttribute('aria-current'));f.querySelector('[data-done]').hidden=true;if(cur===N-1)summary();if(focus)window.scrollTo({top:document.querySelector('.ob-wrap').offsetTop-12,behavior:'smooth'});if(focus)steps[cur].querySelector('h2').focus({preventScroll:true});const ol=tabs[cur].closest('ol');ol.scrollLeft=tabs[cur].offsetLeft-ol.clientWidth/2+tabs[cur].offsetWidth/2;localStorage.setItem(KEY+'-step',cur)}
// draft save (never bank numbers or files)
function save(){const d={};for(const e of f.elements){if(!e.name||e.type==='file'||e.type==='hidden'||e.hasAttribute('data-nosave')||e.name==='company_website')continue;if(e.type==='radio'||e.type==='checkbox'){if(e.checked)(d[e.name]=d[e.name]||[]).push(e.value)}else if(e.value)d[e.name]=e.value}try{localStorage.setItem(KEY,JSON.stringify(d));const s=document.querySelector('[data-saved]');s.textContent='Draft saved on this device'}catch(_){}}
function load(){try{const d=JSON.parse(localStorage.getItem(KEY)||'{}');for(const e of f.elements){if(!(e.name in d))continue;if(e.type==='radio'||e.type==='checkbox')e.checked=d[e.name].includes(e.value);else e.value=d[e.name]}}catch(_){}}
let t;f.addEventListener('input',()=>{cond();progress();clearTimeout(t);t=setTimeout(save,400)});f.addEventListener('change',()=>{cond();progress();save()});
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g)go(+g.dataset.go);if(e.target.closest('[data-next]'))go(cur+1);if(e.target.closest('[data-prev]'))go(cur-1);if(e.target.closest('[data-again]'))go(0)});
const err=f.querySelector('[data-err]');
f.addEventListener('submit',async e=>{e.preventDefault();err.hidden=true;
 const need=[['contact_name',0,'your name'],['contact_email',0,'your email']].filter(([n])=>!val(n));
 const em=f.elements.contact_email;if(!need.length&&!em.checkValidity())need.push(['contact_email',0,'a valid email']);
 if(need.length){go(0);err.textContent=`Please add ${need.map(x=>x[2]).join(' and ')} on step 1 so I know who sent this.`;err.hidden=false;f.elements[need[0][0]].focus();return}
 if(!f.elements.consent.checked){err.textContent='Please tick the confirmation box above the Send button.';err.hidden=false;f.elements.consent.focus();return}
 const fd=new FormData(f);for(const k of new Set([...fd.keys()].filter(k=>k.endsWith('[]'))))fd.set(k,fd.getAll(k).join(', '));
 const b=f.querySelector('[data-submit]');b.disabled=true;b.textContent='Sending…';
 try{const r=await fetch('/',{method:'POST',body:fd});if(!r.ok)throw new Error(r.status);
  ['bank_institution','bank_transit','bank_account'].forEach(n=>f.elements[n].value='');save();
  steps.forEach(s=>s.hidden=true);const d=f.querySelector('[data-done]');d.hidden=false;d.focus();window.scrollTo({top:0,behavior:'smooth'})}
 catch(x){err.textContent='That didn\'t send. Check your connection and try again. Your answers are still here.';err.hidden=false}
 finally{b.disabled=false;b.textContent='Send to Dapo'}});
load();cond();progress();go(+(localStorage.getItem(KEY+'-step')||0),false);
})();
</script>
</body>
</html>
'''

def build_onboarding(dist):
    out = dist / 'onboarding'; out.mkdir(parents=True, exist_ok=True)
    (out / 'index.html').write_text(page())
