
'use strict';

const categories = {
  'Preparativos gerais': [
    'Pagamento da igreja',
    'Pagamento da multa de atraso',
    'Alianças',
    'Jantar',
    'Decoração e arranjos da igreja',
    'Lembrancinhas',
    'Local da festa',
    'Convites',
    'Caixas dos padrinhos',
    'Buquê',
    'Almofada das alianças',
    'Data do casamento',
    'Horário do casamento',
    'Documentação do casamento religioso',
    'Documentação do casamento civil',
    'Lista de convidados',
    'Confirmação de presença',
    'Manual dos padrinhos',
    'Transporte dos noivos'
  ],

  'Decoração da festa': [
    'Cortina de LED',
    'Cortina de tecido voil',
    'Jarros de flores',
    'Flores naturais',
    'Armação de mesa',
    'Boleira',
    'Arranjos de mesa',
    'Macarrão de piscina para arranjos',
    'Tule',
    'Cavaletes',
    'Placa de boas-vindas',
    'Bolo fake',
    'Vasos de gesso',
    'Toalhas de mesa'
  ],

  'Roupas e acessórios': [
    'Vestido da noiva',
    'Terno do noivo',
    'Vestido da daminha',
    'Sapatos da noiva',
    'Sapatos do noivo',
    'Gravatas dos padrinhos',
    'Pulseiras das madrinhas'
  ],

  'Beleza': [
    'Cabelo',
    'Maquiagem',
    'Unhas'
  ],

  'Música e entretenimento': [
    'Músicos para a igreja',
    'DJ GUXTA — festa',
    'Iluminação da festa',
    'Sonorização da festa'
  ],

  'Fotografia e filmagem': [
    'Fotógrafo',
    'Filmagem'
  ],

  'Bebidas': [
    'Refrigerantes',
    'Cervejas',
    'Água mineral',
    'Gelo'
  ],

  'Bolos e doces': [
    'Bolo',
    'Bem-casados',
    'Bombons',
    'Mousses',
    'Balas de caramelo'
  ],

  'Itens para alugar': [
    'Mesas',
    'Cadeiras',
    'Caixas térmicas'
  ],

  'Descartáveis e embalagens': [
    'Pratos',
    'Copos',
    'Talheres',
    'Embalagens para bolo',
    'Guardanapos de papel',
    'Forminhas para doces',
    'Embalagens para bem-casados',
    'Fitas para embalar',
    'Laços para lembrancinhas',
    'Copinhos de sobremesa',
    'Mini bombonieres',
    'Tags'
  ],

  'Equipe e serviços': [
    'Garçons',
    'Equipe de cozinha',
    'Limpeza do local da festa'
  ]
};

const $ = id => document.getElementById(id);

const key = 'casamento-v1';

const money = n =>
  Number(n).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });

const initial = () => ({
  date: '',
  items: Object.entries(categories).flatMap(
    ([category, names]) =>
      names.map(name => ({
        id: crypto.randomUUID(),
        category,
        name,
        done: name === 'DJ GUXTA — festa',
        quantity: 0,
        budget: 0,
        paid: 0,
        notes: ''
      }))
  )
});

const clone = x => JSON.parse(JSON.stringify(x));

const validate = data =>
  data &&
  typeof data.date === 'string' &&
  (!data.date || /^\d{4}-\d{2}-\d{2}$/.test(data.date)) &&
  Array.isArray(data.items) &&
  data.items.every(x =>
    x &&
    typeof x.id === 'string' &&
    typeof x.name === 'string' &&
    x.name.trim() &&
    Object.hasOwn(categories, x.category) &&
    typeof x.done === 'boolean' &&
    typeof x.notes === 'string' &&
    ['quantity', 'budget', 'paid'].every(
      k => Number.isFinite(x[k]) && x[k] >= 0
    )
  ) &&
  new Set(data.items.map(x => x.id)).size === data.items.length;

function localBackup() {
  try {
    const x = JSON.parse(localStorage.getItem(key));
    return validate(x) ? x : null;
  } catch {
    return null;
  }
}

const configOK = () =>
  window.ORGANIZADOR_SUPABASE_URL?.startsWith('https://') &&
  !window.ORGANIZADOR_SUPABASE_URL.includes('COLE_') &&
  window.ORGANIZADOR_SUPABASE_KEY &&
  !window.ORGANIZADOR_SUPABASE_KEY.includes('COLE_');

let db;
let session = null;
let weddingId = null;
let version = 0;
let state = null;
let ownerId = null;
let shareCode = '';
let channel = null;
let editing = null;
let busy = false;

const opened = new Set(Object.keys(categories));

function status(t) {
  $('status').textContent = t;
}

function el(tag, txt, cls) {
  const e = document.createElement(tag);

  if (txt !== undefined) {
    e.textContent = txt;
  }

  if (cls) {
    e.className = cls;
  }

  return e;
}

function button(txt, cls, fn) {
  const b = el('button', txt, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
}

function fail(err) {
  alert(err?.message || String(err));
}

function showUI() {
  $('authBox').hidden = !!session;
  $('choiceBox').hidden = !session || !!weddingId;
  $('sessionBox').hidden = !session || !weddingId;
  $('planner').hidden = !session || !weddingId;
  $('date').disabled = !session || !weddingId;

  $('sessionEmail').textContent =
    session?.user?.email || '';

  $('rotateCode').disabled =
    ownerId !== session?.user?.id;
}

async function fetchWedding() {
  if (!weddingId) return;

  const { data, error } = await db
    .from('weddings')
    .select('id,owner_id,data,version,share_code')
    .eq('id', weddingId)
    .single();

  if (error) throw error;

  if (!validate(data.data)) {
    throw Error(
      'Dados remotos inválidos. Não altere o planejamento.'
    );
  }

  state = data.data;
  version = data.version;
  ownerId = data.owner_id;
  shareCode = data.share_code;

  showUI();
  render();

  status('Sincronizado · versão ' + version);
}

async function subscribe() {
  if (channel) {
    await db.removeChannel(channel);
  }

  if (!weddingId) return;

  channel = db
    .channel('wedding-' + weddingId)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'weddings',
        filter: 'id=eq.' + weddingId
      },
      () => {
        if (!busy) {
          fetchWedding().catch(fail);
        }
      }
    )
    .subscribe();
}

async function attach(id) {
  weddingId = id;

  localStorage.setItem(
    'casamento-wedding-id',
    id
  );

  await fetchWedding();
  await subscribe();
}

async function mutate(fn) {
  if (!weddingId || busy) return;

  busy = true;

  const before = clone(state);

  try {
    const updated = clone(state);

    fn(updated);

    if (!validate(updated)) {
      throw Error('Alteração inválida');
    }

    const { data, error } = await db.rpc(
      'save_wedding',
      {
        p_id: weddingId,
        p_version: version,
        p_data: updated
      }
    );

    if (error) {
      if (error.message.includes('CONFLITO_VERSAO')) {
        await fetchWedding();

        alert(
          'Outra pessoa atualizou o casamento antes de você. ' +
          'Carregamos a versão mais recente; confira e ' +
          'refaça sua alteração.'
        );

        return;
      }

      throw error;
    }

    state = updated;
    version = data;

    render();

    status(
      'Salvo e compartilhado · versão ' + version
    );

  } catch (e) {
    state = before;
    fail(e);
  } finally {
    busy = false;
  }
}

function render() {
  if (!state) return;

  const items = state.items;

  const done = items.filter(x => x.done).length;

  const pct = items.length
    ? Math.round(done / items.length * 100)
    : 0;

  const budget = items.reduce(
    (a, x) => a + x.budget,
    0
  );

  const paid = items.reduce(
    (a, x) => a + x.paid,
    0
  );

  const pending = items.reduce(
    (a, x) => a + Math.max(0, x.budget - x.paid),
    0
  );

  $('stats').replaceChildren();

  const stats = [
    ['Total', items.length],
    ['Confirmados', done],
    ['Pendentes', items.length - done],
    ['Previsto', money(budget)],
    ['Pago', money(paid)],
    ['A pagar', money(pending)]
  ];

  for (const [label, value] of stats) {
    const s = el('div', undefined, 'stat');

    s.append(
      el('span', label),
      el('strong', value)
    );

    $('stats').append(s);
  }

  $('progress').value = pct;

  $('percent').textContent =
    pct + '% dos preparativos confirmados';

  $('groups').replaceChildren();

  const q = $('search').value
    .toLowerCase()
    .trim();

  const f = $('filter').value;

  for (const category of Object.keys(categories)) {
    const group = items.filter(
      x => x.category === category
    );

    const visible = group.filter(x =>
      (x.name + ' ' + x.notes)
        .toLowerCase()
        .includes(q) &&
      (
        f === 'all' ||
        x.done === (f === 'yes')
      )
    );

    if (!visible.length && (q || f !== 'all')) {
      continue;
    }

    const d = el('details');

    d.open = opened.has(category);

    d.ontoggle = () => {
      if (d.open) {
        opened.add(category);
      } else {
        opened.delete(category);
      }
    };

    const s = el('summary', category);

    s.append(
      el(
        'span',
        group.filter(x => x.done).length +
        '/' +
        group.length
      )
    );

    d.append(s);

    for (const x of visible) {
      const r = el('div', undefined, 'item');

      const info = el('div');
      info.className = 'info';

      info.append(el('strong', x.name));

      const meta = [
        x.quantity ? 'Qtd: ' + x.quantity : '',
        x.budget || x.paid
          ? 'Previsto: ' + money(x.budget) +
            ' · Pago: ' + money(x.paid)
          : '',
        x.notes
      ]
        .filter(Boolean)
        .join('\n');

      if (meta) {
        info.append(el('small', meta));
      }

      r.append(
        info,

        button(
          x.done ? '✓ Confirmado' : '✕ Pendente',
          x.done ? 'yes' : 'no',
          () => mutate(st => {
            const item = st.items.find(
              i => i.id === x.id
            );

            if (!item) {
              throw Error('Item não encontrado');
            }

            item.done = !item.done;
          })
        ),

        button(
          'Editar',
          'edit',
          () => edit(x)
        ),

        button(
          'Excluir',
          'delete',
          () => {
            if (confirm('Excluir ' + x.name + '?')) {
              mutate(st => {
                st.items = st.items.filter(
                  i => i.id !== x.id
                );
              });
            }
          }
        )
      );

      d.append(r);
    }

    if (!visible.length) {
      d.append(
        el(
          'p',
          'Nenhum item nesta categoria.',
          'item'
        )
      );
    }

    $('groups').append(d);
  }

  $('date').value = state.date;

  const days = state.date
    ? Math.round(
        (
          Date.parse(state.date + 'T00:00:00') -
          new Date().setHours(0, 0, 0, 0)
        ) / 86400000
      )
    : null;

  $('countdown').textContent =
    days === null
      ? 'Defina a data do grande dia'
      : days > 0
        ? 'Faltam ' + days + ' dias'
        : days === 0
          ? 'Hoje é o grande dia!'
          : 'Casamento realizado há ' +
            Math.abs(days) + ' dias';
}

function edit(x) {
  editing = x?.id || null;

  for (const k of [
    'name',
    'quantity',
    'budget',
    'paid',
    'notes'
  ]) {
    $(k).value = x?.[k] ?? '';
  }

  $('category').value =
    x?.category || Object.keys(categories)[0];

  $('dialog').showModal();
}

async function initialize() {
  if (!configOK()) {
    status(
      'Configure supabase-config.js com a URL e ' +
      'a chave pública do novo projeto. ' +
      'Seus dados locais continuam intactos.'
    );
    return;
  }

  if (!window.supabase) {
    status(
      'Biblioteca Supabase indisponível. ' +
      'Confira sua conexão.'
    );
    return;
  }

  db = window.supabase.createClient(
    window.ORGANIZADOR_SUPABASE_URL,
    window.ORGANIZADOR_SUPABASE_KEY
  );

  const { data, error } =
    await db.auth.getSession();

  if (error) throw error;

  session = data.session;

  db.auth.onAuthStateChange((_event, s) => {
    session = s;

    if (!s) {
      weddingId = null;
      state = null;

      if (channel) {
        db.removeChannel(channel);
      }

      channel = null;

      status(
        'Entre para acessar o planejamento.'
      );
    }

    showUI();
  });

  showUI();

  if (session) {
    const remembered = localStorage.getItem(
      'casamento-wedding-id'
    );

    if (remembered) {
      try {
        await attach(remembered);
      } catch {
        weddingId = null;

        localStorage.removeItem(
          'casamento-wedding-id'
        );

        showUI();

        status(
          'Entre com o código do casamento ' +
          'ou crie um novo planejamento.'
        );
      }
    } else {
      status('Crie ou entre em um casamento.');
    }
  } else {
    status(
      'Entre ou crie sua conta para continuar.'
    );
  }

  setInterval(() => {
    if (
      session &&
      weddingId &&
      !busy &&
      !document.hidden
    ) {
      fetchWedding().catch(() => {});
    }
  }, 15000);
}

for (const c of Object.keys(categories)) {
  $('category').append(new Option(c, c));
}

$('login').onclick = async () => {
  if (!db) return;

  const { error } =
    await db.auth.signInWithPassword({
      email: $('email').value.trim(),
      password: $('password').value
    });

  if (error) return fail(error);

  session = (
    await db.auth.getSession()
  ).data.session;

  showUI();

  status(
    'Autenticado. Crie ou entre no casamento.'
  );
};

$('signup').onclick = async () => {
  if (!db) return;

  const { data, error } =
    await db.auth.signUp({
      email: $('email').value.trim(),
      password: $('password').value
    });

  if (error) return fail(error);

  if (data.session) {
    session = data.session;
    showUI();

    status(
      'Conta criada. Crie ou entre no casamento.'
    );
  } else {
    status(
      'Conta criada. Confira seu e-mail para ' +
      'confirmar o cadastro, depois entre.'
    );
  }
};

$('logout').onclick = async () => {
  if (db) {
    await db.auth.signOut();
  }

  weddingId = null;
  state = null;

  localStorage.removeItem(
    'casamento-wedding-id'
  );

  showUI();
};

$('create').onclick = async () => {
  if (!db || !session) return;

  const local = localBackup();

  const message = local
    ? 'Encontramos um planejamento neste aparelho. ' +
      'Criar o casamento compartilhado importando esses dados?'
    : 'Nenhum planejamento salvo neste aparelho. ' +
      'Criar um planejamento inicial?';

  if (!confirm(message)) return;

  const data = local || initial();

  const { data: id, error } = await db.rpc(
    'create_wedding',
    { p_data: data }
  );

  if (error) return fail(error);

  try {
    await attach(id);

    alert(
      'Casamento criado! Compartilhe o código ' +
      'somente com pessoas autorizadas.'
    );
  } catch (e) {
    fail(e);
  }
};

$('join').onclick = async () => {
  if (!db || !session) return;

  const code = $('joinCode').value.trim();

  if (!/^[a-f0-9]{48}$/.test(code)) {
    return alert('Código inválido.');
  }

  const { data: id, error } = await db.rpc(
    'join_wedding',
    { p_code: code }
  );

  if (error) return fail(error);

  try {
    await attach(id);
  } catch (e) {
    fail(e);
  }
};

$('copyCode').onclick = async () => {
  try {
    await navigator.clipboard.writeText(
      shareCode
    );

    alert(
      'Código copiado. Envie somente ' +
      'às pessoas autorizadas.'
    );
  } catch {
    prompt('Copie o código:', shareCode);
  }
};

$('rotateCode').onclick = async () => {
  if (
    !confirm(
      'Renovar o código? O código anterior ' +
      'deixará de aceitar novos participantes.'
    )
  ) {
    return;
  }

  const { data, error } = await db.rpc(
    'rotate_wedding_code',
    { p_id: weddingId }
  );

  if (error) return fail(error);

  shareCode = data;

  alert(
    'Código renovado. Copie o novo código ' +
    'para compartilhar.'
  );
};

$('editor').onsubmit = async e => {
  e.preventDefault();

  const name = $('name').value.trim();

  if (!name) return;

  const oldId = editing;

  const x = {
    id: oldId || crypto.randomUUID(),
    name,
    category: $('category').value,
    done: state.items.find(
      i => i.id === oldId
    )?.done || false,
    quantity: Number($('quantity').value),
    budget: Number($('budget').value),
    paid: Number($('paid').value),
    notes: $('notes').value
  };

  opened.add(x.category);

  $('dialog').close();

  await mutate(st => {
    if (oldId) {
      if (
        !st.items.some(i => i.id === oldId)
      ) {
        throw Error('Item não encontrado');
      }

      st.items = st.items.map(
        i => i.id === oldId ? x : i
      );
    } else {
      st.items.push(x);
    }
  });
};

$('cancel').onclick = () =>
  $('dialog').close();

$('add').onclick = () => edit();

$('search').oninput = render;

$('filter').onchange = render;

$('date').onchange = () => {
  const value = $('date').value;

  mutate(st => {
    st.date = value;
  });
};

$('export').onclick = () => {
  const url = URL.createObjectURL(
    new Blob(
      [JSON.stringify(state, null, 2)],
      { type: 'application/json' }
    )
  );

  const a = el('a');

  a.href = url;
  a.download = 'backup-casamento.json';
  a.click();

  setTimeout(
    () => URL.revokeObjectURL(url),
    1000
  );
};

$('import').onclick = () =>
  $('file').click();

$('file').onchange = async () => {
  try {
    const file = $('file').files[0];

    if (!file) return;

    const data = JSON.parse(
      await file.text()
    );

    if (!validate(data)) {
      throw Error('Backup inválido');
    }

    if (
      confirm(
        'Substituir TODOS os dados do casamento ' +
        'compartilhado pelo backup?'
      )
    ) {
      await mutate(st => {
        st.date = data.date;
        st.items = data.items;
      });
    }
  } catch (e) {
    fail(e);
  } finally {
    $('file').value = '';
  }
};

initialize().catch(fail);
