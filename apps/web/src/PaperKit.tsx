// The living showcase of the paper kit (F-126): /?as=paper.
//
// Every element on one A4 page, each with a line saying what it is for. This is the
// page the owner opens to see the kit, and the page to print when a change to the
// paper layer must be checked on real paper. The sheets themselves are F-128 … F-132.
import type { JSX, ReactNode } from 'react';
import {
  Ability, ArmorClass, FeatureRow, Group, Panel, Pill, Sheet, SkillRow, SheetHeader,
  Ticks, Vital, WeaponTable, WriteField,
} from './paper.js';

function Demo({ title, what, children }: { title: string; what: string; children: ReactNode }): JSX.Element {
  return (
    <div className="paper-demo">
      <div>{children}</div>
      <div className="paper-demo-text"><b>{title}</b>{what}</div>
    </div>
  );
}

/** The weapon table is as wide as the sheet, so it is shown that way, not in a column. */
function WideDemo({ title, what, children }: { title: string; what: string; children: ReactNode }): JSX.Element {
  return (
    <div style={{ marginBottom: '1.2mm' }}>
      <div className="paper-demo-text" style={{ marginBottom: '.8mm' }}><b>{title}</b>{` — ${what}`}</div>
      {children}
    </div>
  );
}

export function PaperKitPage(): JSX.Element {
  return (
    <div className="paper-kit">
      <div className="paper-kit-bar">
        <button type="button" onClick={() => window.print()}>Друкувати</button>
        <span>
          Паперовий набір — дванадцять елементів, з яких збираються всі аркуші. Канон —
          <code> docs/дизайн/ПАПІР.md</code>. Друк: поля «Немає», масштаб 100%.
        </span>
      </div>

      <Sheet>
        <SheetHeader
          name="Паперовий набір"
          caption="Так виглядає кожен аркуш Holotable"
          fields={[
            { label: 'Звідки', value: 'Лист sw5e.com' },
            { label: 'Канон', value: 'ПАПІР.md' },
            { label: 'Формат', value: 'A4, 210 × 297' },
            { label: 'Фарба', value: 'Чорна й червона' },
          ]}
        />

        <Demo title="12 · Шапка аркуша" what="Імʼя в рамці з гострими кінцями, під ним підпис; праворуч сітка полів. Так починається кожен аркуш — персонажа, дроїда, корабля, станції.">
          <div className="paper-legend">вище на цій сторінці — вона й є</div>
        </Demo>

        <Demo title="3 · Щит характеристики + 4 · Червона плашка" what="Модифікатор великим, значення в овалі під ним; назва — білим по червоному зі зрізаним правим кінцем. Під плашкою — рядки сейва й навичок цієї характеристики.">
          <Ability name="Сила (Strength)" modifier={2} score={15}>
            <SkillRow mark="proficient" modifier={4} name="Рятівний кидок" />
            <SkillRow mark="proficient" expertise modifier={4} name="Атлетика" />
          </Ability>
        </Demo>

        <Demo title="5 · Рядок навички" what="○ немає володіння, ● володіння, ◇ експертиза. Модифікатор стоїть на лінійці — його видно здалеку, і його можна виправити олівцем.">
          <div>
            <SkillRow mark="none" modifier={0} name="Природа" />
            <SkillRow mark="proficient" modifier={3} name="Увага" />
            <SkillRow mark="expertise" expertise modifier={7} name="Технологія" note="інт" />
          </div>
        </Demo>

        <Demo title="6 · Пігулка з числом" what="Число в рамці та довга плашка поруч. Для того, що стоїть окремо: бонус майстерності, ініціатива, пасивна увага.">
          <div style={{ display: 'grid', gap: '1.5mm' }}>
            <Pill value="+2" label="Бонус майстерності" />
            <Pill value="+2" label="Ініціатива" />
          </div>
        </Demo>

        <Demo title="7 · Шильда КБ" what="Єдина пʼятикутна рамка на аркуші — щоб КБ не плутався з рештою чисел.">
          <ArmorClass value={16}>
            <div className="paper-legend">броня, щит, захист</div>
          </ArmorClass>
        </Demo>

        <Demo title="8 · Блок життя" what="Пораховане число зверху, під ним лінійка під олівець: максимум друкується, поточне пишеться рукою. Так само тимчасові ХП і паливо корабля.">
          <div style={{ display: 'grid', gap: '1.5mm' }}>
            <Vital label="Максимум ХП" value={16} />
            <Vital label="Тимчасові ХП" />
          </div>
        </Demo>

        <Demo title="9 · Рядок клітинок" what="Витрачене на момент друку закреслене, решта порожня: кубики здоровʼя, рятівні від смерті, використання риси, кубики живлення.">
          <div>
            <div className="paper-legend">кубики здоровʼя 4 × d12 — витрачено 1</div>
            <Ticks total={4} used={1} />
            <div className="paper-legend" style={{ marginTop: '1mm' }}>рятівні від смерті</div>
            <Ticks total={3} /> <Ticks total={3} />
          </div>
        </Demo>

        <WideDemo title="10 · Таблиця зброї" what="Рядок зброї, під ним вужчий рядок властивостей. Числа — моноширинні, щоб стояли одне під одним.">
          <WeaponTable
            rows={[
              { name: 'Віброкира (Vibroaxe)', toHit: '+4', damage: '1d12+2 кінетична', range: '—', under: 'важка, дворучна, Сила 11' },
              { name: 'Станова рукавиця', toHit: '+4', damage: '1d4+2 кінетична', range: '—', under: 'зривна, закріплена, шокова 13' },
            ]}
            blanks={1}
          />
        </WideDemo>

        <Demo title="11 · Риса з лічильником" what="Назва, чим відновлюється, і клітинки використань. Короткий відпочинок — ○, довгий — ●.">
          <div>
            <FeatureRow name="Лють (Rage)" refresh="● довгим" uses={3} used={1} />
            <FeatureRow name="Безбронний захист" refresh="завжди" />
          </div>
        </Demo>

        <Demo title="1 · Панель із вигнутим низом" what="Основна форма аркуша. Підпис — під рамкою, по центру, малими капітелями. Усередині — будь-що.">
          <Panel label="Переваги, опірності, імунітети">
            <div className="paper-legend">опірність кінетичній та енергетичній шкоді під час люті</div>
          </Panel>
        </Demo>

        <Demo title="2 · Пунктирна група" what="Обводить кілька панелей, які читаються разом, і дає їм спільний підпис.">
          <Group label="Чуття й рух">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5mm' }}>
              <Panel label="Швидкість" plain><b>30 фт (9 м)</b></Panel>
              <Panel label="Пасивна увага" plain><b>13</b></Panel>
            </div>
          </Group>
        </Demo>

        <Demo title="Поле під олівець" what="Лінійки й нічого більше — для того, що застосунок не знає: нотатки, здобич, домовленості за столом.">
          <WriteField label="Нотатки" lines={3} />
        </Demo>
      </Sheet>
    </div>
  );
}
