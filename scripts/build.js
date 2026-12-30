// Run from the repository root. Commit the generated static HTML and sitemap.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const projects = require('./projects');
const services = require('./services');
const origin = 'https://portfolio-website-1-sainikghosh.vercel.app';
const route = p => '/projects/' + p.slug;
const image = name => '/media/projects/' + name + '.webp';
const esc = text => text.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
// Reserve layout space for project photos even when they are lazy loaded.
function size(file) {
  const bytes = fs.readFileSync('.'+image(file));
  assert.equal(bytes.toString('ascii', 12, 16), 'VP8 ', file+' must be a lossy WebP');
  return 'width="'+(bytes.readUInt16LE(26)&16383)+'" height="'+(bytes.readUInt16LE(28)&16383)+'"';
}
const logo = p => p.logo ? `<img class="mark ${p.logo}" src="${image(p.logo)}" alt="" width="32" height="32">` : '<span class="mini-sg" aria-hidden="true">SG</span>';
const tags = p => `<span class="tags">${p.tags.map(esc).join(' &nbsp;·&nbsp; ')}</span>`;
const person = {'@type':'Person','@id':origin+'/#person',name:'Sainik Ghosh',url:origin+'/',
  sameAs:['https://github.com/sainikghosh-git','https://www.linkedin.com/in/sainik-ghosh','https://leetcode.com/u/sainikghosh123/','https://www.instagram.com/thatfictionguy/','https://www.youtube.com/@thedetour-123']};
const schema = p => ({'@type':'CreativeWork',name:p.name,description:p.summary,url:origin+route(p),image:origin+image(p.images[0][0]),creator:{'@id':person['@id']}});
const structured = list => JSON.stringify({'@context':'https://schema.org','@graph':[person,...list.map(schema)]},null,2).replaceAll('<','\\u003c');
let home = fs.readFileSync('index.html','utf8');
const favicon = home.match(/<link rel="icon".+>/)[0];
const fonts = home.match(/<link href="https:\/\/fonts.googleapis.com[^>]+>/)[0];
function insert(key, content) {
  const start = '<!-- '+key+' -->', end = '<!-- /'+key+' -->';
  assert(home.includes(start) && home.includes(end));
  home = home.slice(0,home.indexOf(start)+start.length)+'\n'+content+'\n      '+home.slice(home.indexOf(end));
}
insert('cards',projects.map(p=>`        <article class="work-card product" style="--accent:${p.color};--shot:shot-${p.slug}">
          <a class="shot" href="${route(p)}" aria-label="${esc(p.name)} case study"><img src="${image(p.images[0][0])}" alt="${esc(p.images[0][1])}" loading="lazy" decoding="async"></a>
          <div class="product-copy">
            <div class="product-line">${logo(p)}<h3>${p.name}</h3></div>
            <span class="type">${p.category} · <strong>${p.status}</strong></span>
            <p>${esc(p.summary)}</p>
            ${tags(p)}
            <div class="product-actions">
              ${destinations(p,true)}
              <a class="read" href="${route(p)}" aria-label="View case study for ${esc(p.name)}">Case study <span aria-hidden="true">→</span></a>
            </div>
          </div>
        </article>`).join('\n'));
insert('services',services.filter(([,copy])=>copy).map(([label,copy])=>`        <article class="offer">
          <h3>${esc(label)}</h3>
          <p>${esc(copy)}</p>
          <a href="#contact" data-service="${esc(label)}" aria-label="Request a quote for ${esc(label)}">Request a quote ↗</a>
        </article>`).join('\n'));
insert('options',services.map(([label])=>'                <option>'+esc(label)+'</option>').join('\n'));
home=home.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,()=>'<script type="application/ld+json">\n'+structured(projects)+'\n  </script>');
fs.writeFileSync('index.html',home);
assert.equal(new Set(projects.map(route)).size,projects.length);
fs.mkdirSync('projects',{recursive:true});
function destinations(p, home = false) {
  function button(url, label, icon = '') {
    const external = url.startsWith('https:');
    return `<a href="${esc(url)}" aria-label="${esc(label)} · ${esc(p.name)}"${external?' target="_blank" rel="noopener noreferrer"':''}>${icon}${esc(label)} <span aria-hidden="true">${external?'↗':'→'}</span></a>`;
  }
  const links = [];
  if (p.demo && !(home && p.demo === '/')) {
    const label = home && p.status === 'Staging' ? 'Preview' : p.demoLabel || 'Live demo';
    links.push(button(p.demo, label));
  }
  if (p.repo) {
    const icon = '<img src="/media/icons/github.svg" width="21" height="21" alt="">';
    if (home && links.length) {
      links.push(`<a href="${esc(p.repo)}" class="repo-icon" aria-label="GitHub · ${esc(p.name)}" title="View on GitHub" target="_blank" rel="noopener noreferrer">${icon}</a>`);
    } else links.push(button(p.repo, links.length ? 'GitHub' : 'View on GitHub', icon));
  }
  if (!links.length) links.push(button((home ? route(p) : '') + '#screens', 'View screenshots'));
  return `<div class="destinations">${links.join('')}</div>`;
}
function photo([file,caption],i) {
  return `<figure class="${i?'detail':'lead-shot'}"><a href="${image(file)}" data-photo aria-label="Enlarge image, ${esc(caption)}"><img src="${image(file)}" alt="${esc(caption)}" ${size(file)} ${i?'loading="lazy"':'fetchpriority="high"'}><span aria-hidden="true">⤢</span></a><figcaption>${esc(caption)}</figcaption></figure>`;
}
projects.forEach((p,i)=>{
  const prev=projects.at(i-1), next=projects[(i+1)%projects.length];
  assert(/^[a-z0-9-]+$/.test(p.slug) && p.learning && p.images.length);
  const title=esc(p.name+' | '+p.category+' | Sainik Ghosh');
  const url=origin+route(p);
  const html=`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${esc(p.summary)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${esc(p.summary)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${origin+image(p.images[0][0])}">
  <meta property="og:image:alt" content="${esc(p.images[0][1])}">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${structured([p])}</script>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  ${fonts}
  ${favicon}
  <link rel="stylesheet" href="/style.css">
  <link rel="stylesheet" href="/portfolio.css">
  <script defer src="/case.js"></script>
</head>
<body class="study" style="--accent:${p.color};--shot:shot-${p.slug}">
  <a class="skip" href="#study">Skip to case study</a>
  <header class="study-nav">
    <a class="brand-logo" href="/" aria-label="Sainik Ghosh home"><span class="logo-mark">SG</span></a>
    <a href="/#work" data-back>← Projects</a>
    <a class="btn-talk" href="/#contact">Hire Me ↗</a>
  </header>
  <main id="study">
    <div class="intro">
      <div>
        <div class="product-line">${logo(p)}<span class="type">${p.category} · <strong>${p.status}</strong></span></div>
        <h1>${p.name}</h1>
        <p class="deck">${esc(p.title)}</p>
        ${tags(p)}
        ${destinations(p)}
      </div>
      ${photo(p.images[0],0)}
    </div>
    <div class="two">
      <section><h2>The problem</h2><p>${esc(p.problem)}</p></section>
      <section><h2>The approach</h2><p>${esc(p.approach)}</p></section>
    </div>
    <section class="walk">
      <div>
        <h2>${esc(p.walkthrough)}</h2>
        <ol>${p.steps.map(([heading,body])=>`<li><h3>${esc(heading)}</h3><p>${esc(body)}</p></li>`).join('\n        ')}</ol>
      </div>
      <div class="gallery" id="screens">${p.images.slice(1).map((img,j)=>photo(img,j+1)).join('\n        ')}</div>
    </section>
    <section class="technical"><h2>Technical design</h2><p>${esc(p.architecture)}</p>
      ${p.flow?'<ol class="flow">'+p.flow.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ol>':''}
    </section>
    <div class="two">
      <section><h2>My contribution</h2><p>${esc(p.role)}</p></section>
      <section><h2>A design decision</h2><p>${esc(p.decision)}</p></section>
      <section><h2>What I learned</h2><p>${esc(p.learning)}</p></section>
      <section><h2>Status and next steps</h2><p>${esc(p.limits)}</p></section>
    </div>
    <a class="enquire" href="/#contact">Discuss a project <span>↗</span></a>
    <nav class="neighbours" aria-label="Case studies">
      <a href="${route(prev)}"><small>← Previous</small>${prev.name}</a>
      <a href="${route(next)}"><small>Next →</small>${next.name}</a>
    </nav>
  </main>
  <dialog aria-label="Project screenshots">
    <form method="dialog"><button aria-label="Close image">Close ×</button></form>
    <img alt="">
    <div class="controls"><button data-step="-1" aria-label="Previous image">←</button><p aria-live="polite"></p><button data-step="1" aria-label="Next image">→</button></div>
  </dialog>
</body>
</html>
`;
  fs.writeFileSync('.'+route(p)+'.html',html.replace(/[ \t]+$/gm,''));
});
fs.writeFileSync('sitemap.xml','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+['/',...projects.map(route)].map(path=>'  <url><loc>'+origin+path+'</loc></url>').join('\n')+'\n</urlset>\n');
