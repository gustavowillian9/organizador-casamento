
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

const money = value =>
  Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });

const clone = data =>
  JSON.parse(JSON.stringify(data));

const LOCAL_KEY = 'casamento-v1';

const WEDDING_ID =
  window.ORGANIZADOR_CASAMENTO_ID;

let db = null;
let state = null;
let version = 0;
let busy = false;
let editingId = null;
let helpingId = null;

const opened = new Set(Object.keys(categories));

function initial() {
  return {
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
          notes: '',
          helpers: []
        }))
    )
  };
}

function valid(data) {
  if (
    !data ||
    typeof data.date !== 'string' ||
    !Array.isArray(data.items)
  ) {
    return false;
  }

  if (
    data.date &&
    !/^\d{4}-\d{2}-\d{2}$/.test(data.date)
  ) {
    return false;
  }

  const ids = new Set();

  for (const item of data.items) {
    if (
      !item ||
      typeof item.id !== 'string' ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      !Object.hasOwn(categories, item.category) ||
      typeof item.done !== 'boolean' ||
      typeof item.notes !== 'string'
    ) {
      return false;
    }

    ids.add(item.id);

    for (const field of [
      'quantity',
      'budget',
      'paid'
    ]) {
      if (
        !Number.isFinite(item[field]) ||
        item[field] < 0
      ) {
        return false;
      }
    }

    if (
      item.helpers !== undefined &&
      (
        !Array.isArray(item.helpers) ||
        !item.helpers.every(h =>
          h &&
          typeof h.id === 'string' &&
          typeof h.name === 'string' &&
          typeof h.note === 'string'
        )
      )
    ) {
      return false;
    }
  }

  return true;
}

function normalize(data) {
  const result = clone(data);

  result.items = result.items.map(item => ({
    ...item,
    helpers: Array.isArray(item.helpers)
      ? item.helpers
      : []
  }));

  return result;
}

function localBackup() {
  try {
    const data = JSON.parse(
      localStorage.getItem(LOCAL_KEY)
    );

    return valid(data)
      ? normalize(data)
      : null;
  } catch {
    return null;
  }
}

function el(tag, text, className) {
  const element = document.createElement(tag);

  if (text !== undefined) {
    element.textContent = text;
  }

  if (className) {
    element.className = className;
  }

  return element;
}

function button(text, className, callback) {
  const element = el(
    'button',
    text,
    className
  );

  element.type = 'button';
  element.onclick = callback;
  element.disabled = busy;

  return element;
}

function connection(message) {
  $('connection').textContent = message;
}

function errorMessage(error) {
  console.error(error);

  alert(
    error?.message ||
    'Não foi possível realizar a operação.'
  );
}

function findItem(data, id) {
  return data.items.find(
    item => item.id === id
  );
}

// Lê o planejamento compartilhado no Supabase.
async function load() {
  const { data, error } = await db.rpc(
    'family_plan_read',
    { p_id: WEDDING_ID }
  );

  if (error) throw error;

  if (!data) {
    throw Error(
      'Planejamento não encontrado no Supabase.'
    );
  }

  if (!valid(data.data)) {
    throw Error(
      'O planejamento remoto possui dados inválidos.'
    );
  }

  state = normalize(data.data);
  version = Number(data.version);

  $('planner').hidden = false;
  $('date').disabled = false;

  render();

  connection(
    '✓ Lista sincronizada · versão ' + version
  );
}

// Salva usando controle de versão.
// Se duas pessoas editarem ao mesmo tempo,
// evita substituir alterações silenciosamente.
async function saveChange(change) {
  if (busy || !state) return false;

  busy = true;
  connection('Salvando alteração...');

  try {
    const updated = clone(state);

    change(updated);

    if (!valid(updated)) {
      throw Error('Dados inválidos.');
    }

    const { data, error } = await db.rpc(
      'family_plan_save',
      {
        p_id: WEDDING_ID,
        p_version: version,
        p_data: updated
      }
    );

    if (error) {
      if (
        error.message.includes(
          'CONFLITO_VERSAO'
        )
      ) {
        await load();

        alert(
          'Outra pessoa atualizou a lista antes de você. ' +
          'A versão mais recente foi carregada. ' +
          'Confira e repita sua alteração.'
        );

        return false;
      }

      throw error;
    }

    state = updated;
    version = Number(data);

    render();

    connection(
      '✓ Alteração salva para todos · versão ' +
      version
    );

    return true;

  } catch (error) {
    errorMessage(error);

    connection(
      'Erro ao salvar. Confira sua conexão.'
    );

    return false;

  } finally {
    busy = false;
  }
}

function render() {
  if (!state) return;

  const items = state.items;

  const confirmed = items.filter(
    item => item.done
  ).length;

  const percent = items.length
    ? Math.round(
        confirmed / items.length * 100
      )
    : 0;

  const budget = items.reduce(
    (sum, item) => sum + item.budget,
    0
  );

  const paid = items.reduce(
    (sum, item) => sum + item.paid,
    0
  );

  const pending = items.reduce(
    (sum, item) =>
      sum + Math.max(
        0,
        item.budget - item.paid
      ),
    0
  );

  const offers = items.reduce(
    (sum, item) =>
      sum + item.helpers.length,
    0
  );

  const stats = [
    ['Total de itens', items.length],
    ['Confirmados', confirmed],
    ['Pendentes', items.length - confirmed],
    ['Ajudas oferecidas', offers],
    ['Valor previsto', money(budget)],
    ['Valor pago', money(paid)],
    ['A pagar', money(pending)]
  ];

  $('stats').replaceChildren();

  for (const [label, value] of stats) {
    const card = el(
      'div',
      undefined,
      'stat'
    );

    card.append(
      el('span', label),
      el('strong', value)
    );

    $('stats').append(card);
  }

  $('progress').value = percent;

  $('percent').textContent =
    percent +
    '% dos preparativos confirmados';

  $('date').value = state.date;

  if (!state.date) {
    $('countdown').textContent =
      'Defina a data do grande dia';
  } else {
    const today = new Date();

    today.setHours(0, 0, 0, 0);

    const target = new Date(
      state.date + 'T00:00:00'
    );

    const days = Math.round(
      (target - today) / 86400000
    );

    $('countdown').textContent =
      days > 0
        ? 'Faltam ' + days + ' dias'
        : days === 0
          ? 'Hoje é o grande dia!'
          : 'Casamento realizado há ' +
            Math.abs(days) + ' dias';
  }

  const search = $('search').value
    .trim()
    .toLowerCase();

  const filter = $('filter').value;

  $('groups').replaceChildren();

  for (
    const category of Object.keys(categories)
  ) {
    const group = items.filter(
      item => item.category === category
    );

    const visible = group.filter(item => {
      const matchesSearch = (
        item.name +
        ' ' +
        item.notes +
        ' ' +
        item.helpers.map(
          helper => helper.name
        ).join(' ')
      ).toLowerCase().includes(search);

      const matchesFilter =
        filter === 'all' ||
        (filter === 'yes' && item.done) ||
        (filter === 'no' && !item.done) ||
        (
          filter === 'help' &&
          item.helpers.length > 0
        );

      return matchesSearch && matchesFilter;
    });

    if (
      visible.length === 0 &&
      (search || filter !== 'all')
    ) {
      continue;
    }

    const details = el('details');

    details.open = opened.has(category);

    details.ontoggle = () => {
      if (details.open) {
        opened.add(category);
      } else {
        opened.delete(category);
      }
    };

    const summary = el(
      'summary',
      category
    );

    summary.append(
      el(
        'span',
        group.filter(
          item => item.done
        ).length +
        '/' +
        group.length
      )
    );

    details.append(summary);

    for (const item of visible) {
      const wrapper = el(
        'div',
        undefined,
        'item'
      );

      const main = el(
        'div',
        undefined,
        'item-main'
      );

      const info = el(
        'div',
        undefined,
        'info'
      );

      info.append(
        el('strong', item.name)
      );

      const metadata = [
        item.quantity
          ? 'Quantidade: ' + item.quantity
          : '',

        item.budget || item.paid
          ? 'Previsto: ' +
            money(item.budget) +
            ' · Pago: ' +
            money(item.paid)
          : '',

        item.notes
      ].filter(Boolean).join('\n');

      if (metadata) {
        info.append(
          el('small', metadata)
        );
      }

      const actions = el(
        'div',
        undefined,
        'item-buttons'
      );

      // Botão 1: Confirmado
      actions.append(
        button(
          '✓ Confirmado',
          item.done
            ? 'confirmed'
            : 'confirmed inactive',

          () => {
            if (item.done) return;

            saveChange(data => {
              const target = findItem(
                data,
                item.id
              );

              if (!target) {
                throw Error(
                  'Item não encontrado.'
                );
              }

              target.done = true;
            });
          }
        )
      );

      // Botão 2: Pendente
      actions.append(
        button(
          '✕ Pendente',
          !item.done
            ? 'pending'
            : 'pending inactive',

          () => {
            if (!item.done) return;

            saveChange(data => {
              const target = findItem(
                data,
                item.id
              );

              if (!target) {
                throw Error(
                  'Item não encontrado.'
                );
              }

              target.done = false;
            });
          }
        )
      );

      // Botão 3: Vou te ajudar
      actions.append(
        button(
          '♡ Vou te ajudar',
          'help',
          () => openHelp(item)
        )
      );

      actions.append(
        button(
          'Editar',
          'secondary',
          () => openEditor(item)
        )
      );

      actions.append(
        button(
          'Excluir',
          'secondary delete',
          () => {
            if (
              !confirm(
                'Excluir "' +
                item.name +
                '" da lista?'
              )
            ) {
              return;
            }

            saveChange(data => {
              data.items = data.items.filter(
                x => x.id !== item.id
              );
            });
          }
        )
      );

      main.append(info, actions);

      wrapper.append(main);

      if (item.helpers.length) {
        const helpList = el(
          'div',
          undefined,
          'help-list'
        );

        helpList.append(
          el(
            'strong',
            '❤️ Pessoas que vão ajudar:'
          )
        );

        for (const helper of item.helpers) {
          const paragraph = el('p');

          const text =
            helper.name +
            (
              helper.note
                ? ' — ' + helper.note
                : ''
            );

          paragraph.append(
            document.createTextNode(text)
          );

          paragraph.append(
            button(
              'Remover ajuda',
              'secondary',
              () => {
                if (
                  !confirm(
                    'Remover a ajuda de ' +
                    helper.name + '?'
                  )
                ) {
                  return;
                }

                saveChange(data => {
                  const target = findItem(
                    data,
                    item.id
                  );

                  if (!target) {
                    throw Error(
                      'Item não encontrado.'
                    );
                  }

                  target.helpers =
                    target.helpers.filter(
                      h => h.id !== helper.id
                    );
                });
              }
            )
          );

          helpList.append(paragraph);
        }

        wrapper.append(helpList);
      }

      details.append(wrapper);
    }

    if (!visible.length) {
      details.append(
        el(
          'p',
          'Nenhum item nesta categoria.',
          'item'
        )
      );
    }

    $('groups').append(details);
  }
}

// Janela de edição.
function openEditor(item = null) {
  editingId = item?.id || null;

  for (const field of [
    'name',
    'quantity',
    'budget',
    'paid',
    'notes'
  ]) {
    $(field).value =
      item?.[field] ?? '';
  }

  $('category').value =
    item?.category ||
    Object.keys(categories)[0];

  $('editorDialog').showModal();
}

// Janela para registrar uma ajuda.
function openHelp(item) {
  helpingId = item.id;

  $('helpItem').textContent =
    'Preparativo: ' + item.name;

  $('helperName').value = '';
  $('helperNote').value = '';

  $('helpDialog').showModal();
}

$('editor').onsubmit = async event => {
  event.preventDefault();

  const name = $('name').value.trim();

  if (!name) return;

  const currentId = editingId;

  const updated = {
    id: currentId || crypto.randomUUID(),
    category: $('category').value,
    name,
    quantity: Number(
      $('quantity').value || 0
    ),
    budget: Number(
      $('budget').value || 0
    ),
    paid: Number(
      $('paid').value || 0
    ),
    notes: $('notes').value
  };

  const success = await saveChange(data => {
    if (currentId) {
      const item = findItem(
        data,
        currentId
      );

      if (!item) {
        throw Error(
          'Item não encontrado.'
        );
      }

      Object.assign(item, updated);
    } else {
      data.items.push({
        ...updated,
        done: false,
        helpers: []
      });
    }
  });

  if (success) {
    opened.add(updated.category);
    $('editorDialog').close();
    render();
  }
};

$('helpForm').onsubmit = async event => {
  event.preventDefault();

  const name = $('helperName').value.trim();
  const note = $('helperNote').value.trim();

  if (!name) return;

  const itemId = helpingId;

  const success = await saveChange(data => {
    const item = findItem(data, itemId);

    if (!item) {
      throw Error(
        'Este item não está mais disponível.'
      );
    }

    item.helpers.push({
      id: crypto.randomUUID(),
      name,
      note
    });
  });

  if (success) {
    $('helpDialog').close();

    alert(
      'Obrigado, ' + name +
      '! Sua ajuda foi registrada.'
    );
  }
};

$('cancelEdit').onclick = () =>
  $('editorDialog').close();

$('cancelHelp').onclick = () =>
  $('helpDialog').close();

$('add').onclick = () =>
  openEditor();

$('search').oninput = render;

$('filter').onchange = render;

$('date').onchange = async () => {
  const date = $('date').value;

  await saveChange(data => {
    data.date = date;
  });
};

// Exportação de backup.
$('export').onclick = () => {
  if (!state) return;

  const blob = new Blob(
    [JSON.stringify(state, null, 2)],
    { type: 'application/json' }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = 'backup-casamento.json';

  link.click();

  setTimeout(
    () => URL.revokeObjectURL(url),
    1000
  );
};

// Importação de backup.
$('import').onclick = () =>
  $('file').click();

$('file').onchange = async () => {
  try {
    const file = $('file').files[0];

    if (!file) return;

    const imported = JSON.parse(
      await file.text()
    );

    if (!valid(imported)) {
      throw Error(
        'O arquivo de backup é inválido.'
      );
    }

    if (
      !confirm(
        'Atenção: importar este backup ' +
        'vai substituir a lista compartilhada. ' +
        'Deseja continuar?'
      )
    ) {
      return;
    }

    const normalized = normalize(imported);

    await saveChange(data => {
      data.date = normalized.date;
      data.items = normalized.items;
    });

  } catch (error) {
    errorMessage(error);
  } finally {
    $('file').value = '';
  }
};

// Configuração inicial e sincronização.
async function start() {
  if (
    !window.supabase ||
    !window.ORGANIZADOR_SUPABASE_URL ||
    !window.ORGANIZADOR_SUPABASE_KEY ||
    !WEDDING_ID
  ) {
    connection(
      'Erro: configuração do Supabase ausente.'
    );

    return;
  }

  db = window.supabase.createClient(
    window.ORGANIZADOR_SUPABASE_URL,
    window.ORGANIZADOR_SUPABASE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    }
  );

  await load();

  // Na primeira utilização, o banco começa vazio.
  // Importa os dados antigos deste navegador, se existirem.
  if (version === 0 && state.items.length === 0) {
    const backup = localBackup();

    await saveChange(data => {
      const source = backup || initial();

      data.date = source.date;
      data.items = source.items;
    });
  }

  // Verifica atualizações de outros aparelhos
  // a cada 5 segundos.
  setInterval(async () => {
    if (
      busy ||
      document.hidden ||
      $('editorDialog').open ||
      $('helpDialog').open
    ) {
      return;
    }

    try {
      await load();
    } catch (error) {
      connection(
        'Sem conexão. Tentando sincronizar...'
      );
    }
  }, 5000);

  document.addEventListener(
    'visibilitychange',
    () => {
      if (!document.hidden && !busy) {
        load().catch(console.error);
      }
    }
  );
}

// Preenche categorias do formulário.
for (const category of Object.keys(categories)) {
  $('category').append(
    new Option(category, category)
  );
}

start().catch(error => {
  console.error(error);

  connection(
    'Não foi possível carregar o casamento: ' +
    error.message
  );
});
