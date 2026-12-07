const HTML = 'http://www.w3.org/1999/xhtml'
const SVG = 'http://www.w3.org/2000/svg'
const MATHML = 'http://www.w3.org/1998/Math/MathML'
const XLINK = 'http://www.w3.org/1999/xlink'
const words = (value) => new Set(value.split(/\s+/))

const tags = {
  [HTML]: words('mjx-container mjx-assistive-mml'),
  [SVG]: words('svg defs g path use rect line polyline polygon circle ellipse text tspan title desc'),
  [MATHML]: words('math maction menclose merror mfenced mfrac mi mlabeledtr mmultiscripts mn mo mover mpadded mphantom mprescripts mroot mrow ms mspace msqrt mstyle msub msubsup msup mtable mtd mtext mtr munder munderover none semantics annotation'),
}
const attributes = words('jax display overflow justify role aria-hidden aria-label aria-labelledby aria-describedby focusable unselectable encoding data-mml-node data-c data-mjx-error data-mjx-texclass viewBox width height x y x1 y1 x2 y2 cx cy rx ry r d points transform preserveAspectRatio stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset fill-rule font-family font-size text-anchor opacity displaystyle scriptlevel stretchy symmetric largeop movablelimits accent accentunder fence separator form lspace rspace maxsize minsize mathvariant mathsize depth linethickness notation voffset rowspan columnspan rowalign columnalign rowspacing columnspacing frame framespacing rowlines columnlines equalrows equalcolumns side minlabelspacing open close separators')
const colors = words('color fill stroke mathcolor mathbackground')
const safeColor = /^(?:[a-z]+|#[\da-f]{3,8}|rgba?\([\d.,% +\-]+\))$/i
const glyphId = /^MJX-[\w.-]+$/
const layoutStyle = /^(?:vertical-align|(?:min-|max-)?(?:width|height)|font-size|(?:margin|padding)-(?:top|bottom|left|right))\s*:\s*[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|ex|rem|%)?$/

// Mount the filtered DOM directly so HTML parsing cannot change the element namespaces.
export function cleanMathOutput(root) {
  if (root?.namespaceURI !== HTML || root.localName !== 'mjx-container') return null
  const glyphs = new Set()
  for (const element of root.querySelectorAll('defs path[id]')) {
    if (element.namespaceURI === SVG && glyphId.test(element.id)) glyphs.add('#' + element.id)
  }
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (!tags[element.namespaceURI]?.has(element.localName)) {
      if (element.namespaceURI === SVG && element.localName === 'a') element.replaceWith(...element.childNodes)
      else element.remove()
      continue
    }
    for (const attribute of [...element.attributes]) {
      const { name, value, namespaceURI } = attribute
      if (element.namespaceURI === SVG && element.localName === 'use' && glyphs.has(value)
          && ((!namespaceURI && name === 'href') || (namespaceURI === XLINK && name === 'xlink:href'))) continue
      if (!namespaceURI) {
        if (attributes.has(name) || (colors.has(name) && safeColor.test(value)) || (name === 'id' && glyphId.test(value))) continue
        if (name === 'class') {
          const classes = value.split(/\s+/).filter((entry) => /^(?:MathJax|(?:mjx|MJX)-[\w-]+)$/.test(entry))
          if (classes.length) { element.setAttribute(name, classes.join(' ')); continue }
        }
        if (name === 'style') {
          const declarations = value.split(';').map((entry) => entry.trim()).filter((entry) => layoutStyle.test(entry))
          if (declarations.length) { element.setAttribute(name, declarations.join('; ')); continue }
        }
      }
      element.removeAttributeNode(attribute)
    }
  }
  return root.querySelector('svg') ? root : null
}
