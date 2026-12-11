// Quorum — the plain-language layer, in Hindi.
//
// Written as whole sentences, not English fragments glued together: Hindi puts
// the verb last and the numbers in a different order, so every line below is a
// complete template. Financial words are the ones Indian financial Hindi
// actually uses — बिक्री, मुनाफ़ा, मार्जिन, बकाया वसूली — and every sentence keeps
// the same number the English version prints.

const num = (x) => Number(x).toLocaleString('en-IN');

export function narrateHi({ pred, verdict, code }) {
  const p = Math.round(pred.prob * 100);
  const f = pred.features;
  const better = pred.prob >= 0.5;
  const struck = verdict.struck;

  const oneLine = better
    ? `हमारा अनुमान है कि अगले चार हफ़्तों में ${code} का भाव सूचकांक से बेहतर रहेगा: सौ में से ${p} बार।`
    : `हमारा अनुमान है कि अगले चार हफ़्तों में ${code} का भाव सूचकांक से पीछे रहेगा: सौ में से ${100 - p} बार।`;

  const why = [];
  const marginPart = f.margin != null ? `, और मुनाफ़े का मार्जिन ${f.margin}% रहा` : '';
  if (f.revYoY != null) {
    why.push(`पिछली तिमाही में बिक्री एक साल पहले के मुक़ाबले ${Math.abs(f.revYoY)}% ${f.revYoY >= 0 ? 'बढ़ी' : 'घटी'}${marginPart}।`);
  } else if (f.patYoY != null) {
    why.push(`पिछली तिमाही में मुनाफ़ा एक साल पहले के मुक़ाबले ${Math.abs(f.patYoY)}% ${f.patYoY >= 0 ? 'बढ़ा' : 'घटा'}${marginPart}।`);
  }
  why.push(`पिछले तीन महीनों में शेयर का भाव सूचकांक से ${Math.abs(f.mom60 * 100).toFixed(1)} अंक ${f.mom60 >= 0 ? 'आगे' : 'पीछे'} रहा।`);
  if (f.fund && f.fund.recvGap > 12) {
    why.push(`एक बात हमें ठीक नहीं लगी: ग्राहक भुगतान में देरी कर रहे हैं। बकाया वसूली बिक्री से ${f.fund.recvGap.toFixed(0)} अंक तेज़ बढ़ी है।`);
  }

  const ignored = struck.length
    ? struck.length === 1
      ? 'इस बार एक दावा हटाना पड़ा, क्योंकि उद्धरण या स्रोत जाँच में खरा नहीं उतरा।'
      : `इस बार ${num(struck.length)} दावे हटाने पड़े, क्योंकि उद्धरण या स्रोत जाँच में खरे नहीं उतरे।`
    : 'इस बार इस नाम पर कुछ भी हटाना नहीं पड़ा।';

  const hype = f.flaggedRecent
    ? f.flaggedRecent === 1
      ? 'पिछले दो हफ़्तों में इस नाम पर एक ख़बर बिना पुष्टि की या संगठित थी, इसलिए हमने अनुमान को सिक्का उछालने के क़रीब रखा, उसके पीछे नहीं चले।'
      : `पिछले दो हफ़्तों में इस नाम पर ${num(f.flaggedRecent)} ख़बरें बिना पुष्टि की या संगठित थीं, इसलिए हमने अनुमान को सिक्का उछालने के क़रीब रखा, उनके पीछे नहीं चले।`
    : null;

  const risk = `एक शेयर पर चार हफ़्ते का अनुमान, अच्छी रिसर्च के बाद भी, सिक्का उछालने जैसा ही है। यह सिर्फ़ काग़ज़ी पोज़िशन है, निवेश सलाह नहीं, और ${p}% के आसपास का दायरा लगभग ${Math.round(verdict.band * 100)} अंक चौड़ा है।`;

  return { oneLine, why, ignored, hype, risk, headline: oneLine, lang: 'hi' };
}
