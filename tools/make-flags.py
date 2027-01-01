# fonts/flags.woff2: country-flag-emoji-polyfill(MIT)의 Twemoji 깃발 글꼴(CC-BY 4.0)에서 js/country.js의 나라 깃발만 남긴다.
# 쓰는 법: python3 tools/make-flags.py <TwemojiCountryFlags.woff2> <나라 코드 목록 파일> fonts/flags.woff2
#   코드 목록: node -e "import('./js/country.js').then(m=>console.log(m.COUNTRIES.map(c=>c.code).join(' ')))" > codes.txt
import sys
from fontTools.ttLib import TTFont
from fontTools import subset
src, codes_file, out = sys.argv[1:]
codes = set(open(codes_file).read().split())
f = TTFont(src)
cmap = f.getBestCmap()
letter = {cmap[0x1F1E6 + i]: chr(65 + i) for i in range(26) if 0x1F1E6 + i in cmap}
kept = set()
for lookup in f['GSUB'].table.LookupList.Lookup:
    for st in lookup.SubTable:
        if st.LookupType == 7: st = st.ExtSubTable
        if not hasattr(st, 'ligatures'): continue
        for first, ligs in list(st.ligatures.items()):
            keep = []
            for lig in ligs:
                name = ''.join(letter.get(g, '?') for g in [first, *lig.Component])
                if name in codes: keep.append(lig); kept.add(name)
            if keep: st.ligatures[first] = keep
            else: del st.ligatures[first]
print('kept', len(kept), 'missing', sorted(codes - kept))
opts = subset.Options(); opts.layout_features = ['*']; opts.flavor = 'woff2'; opts.drop_tables += ['FFTM']
sub = subset.Subsetter(opts); sub.populate(unicodes=range(0x1F1E6, 0x1F200)); sub.subset(f)
f.flavor = 'woff2'; f.save(out)
