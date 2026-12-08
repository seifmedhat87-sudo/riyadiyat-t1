(function(){
  var rows = window.BANK || [];
  var PAGE = 40, shown = PAGE;
  var list = document.getElementById('bankList');
  var fu = document.getElementById('fUnit'), fl = document.getElementById('fLesson'),
      fk = document.getElementById('fKind'), ft = document.getElementById('fText'),
      fc = document.getElementById('fCount'), more = document.getElementById('more');
  function cur(){
    var u = fu.value, l = fl.value, k = fk.value, t = ft.value.trim();
    return rows.filter(function(r){
      if (u && String(r.u) !== u) return false;
      if (l && r.l !== l) return false;
      if (k && r.k !== k) return false;
      if (t && (r.q.indexOf(t) < 0 && r.w.indexOf(t) < 0)) return false;
      return true;
    });
  }
  function card(r, i){
    var body = '<div class="q-top"><span class="q-id">' + r.l + '</span><div class="q-body">' +
      '<p class="q-prompt">' + r.q + '</p></div></div>';
    if (r.k === 'mcq'){
      var o = r.o.map(function(x, j){
        return '<label class="opt"><input type="radio" name="bk'+i+'"' + (j === r.ok ? ' data-ok="1"' : '') +
          '><span class="eq m">' + x + '</span></label>';
      }).join('');
      return '<div class="q" data-mode="mcq" data-q="bk'+i+'">' + body + '<div class="opts">' + o + '</div></div>';
    }
    return '<div class="q" data-answer="' + r.a + '"' + (r.k === 'pm' ? ' data-pm="1"' : '') +
      ' data-q="' + (r.i || ('bk' + i)) + '">' +
      body + '<div class="answer-row"><input class="in" placeholder="اكتب الإجابة" autocomplete="off">' +
      '<button class="btn btn-sm btn-ghost" data-act="check">تحقق</button></div></div>';
  }
  function paint(){
    var res = cur();
    shown = Math.min(shown, res.length) || PAGE;
    var slice = res.slice(0, shown);
    list.innerHTML = slice.map(card).join('') || '<p class="prose">لا نتائج.</p>';
    fc.innerHTML = '<b>' + res.length + '</b> سؤالًا';
    more.style.display = res.length > shown ? '' : 'none';
    if (window.__bindQs) window.__bindQs(list);
    if (window.PhotoAnswers) window.PhotoAnswers.attachAll(list);
  }
  [fu, fl, fk, ft].forEach(function(el){ el.addEventListener('input', function(){ shown = PAGE; paint(); }); });
  more.addEventListener('click', function(){ shown += PAGE; paint(); });
  paint();
})();
