(() => {
  const cards = Array.from(document.querySelectorAll('a, [data-url], .card, article')).map((e) => e.innerText || '').filter((t) => t.includes('Сектор 17'));
  const text = document.body.innerText;
  return { hasSector: text.includes('Сектор 17: Эхо Гелиоса'), cards: cards.slice(0, 3).map((t) => t.replace(/\s+/g, ' ').slice(0, 160)), title: document.title, count: document.getElementById('total')?.innerText, links: Array.from(document.querySelectorAll('a[href*="sector-17"]')).map((a) => a.getAttribute('href')) };
})()
