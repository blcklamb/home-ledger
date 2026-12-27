import { CATEGORY_GROUPS, type Scope } from '../shared/transaction.ts';

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, text = '', className = '', ...children: Node[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  node.append(...children);
  return node;
}

export function row(title: string, detail: string, end: Node): HTMLLIElement {
  return element('li', '', '', element('div', title, '', element('div', detail, 'muted')), end);
}

export function button(text: string, label: string, onClick: (self: HTMLButtonElement) => void): HTMLButtonElement {
  const node = element('button', text);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.addEventListener('click', () => onClick(node));
  return node;
}

export function fillCategories(select: HTMLSelectElement, scope?: Scope): void {
  const groups = CATEGORY_GROUPS.filter((group) => !scope || group.scope === scope);
  select.replaceChildren(...groups.map(({ name, categories }) => {
    const group = document.createElement('optgroup');
    group.label = name;
    group.append(...categories.map((item) => new Option(item, item)));
    return group;
  }));
}

export const digits = (value: string) => Number(value.replace(/\D/g, ''));

/** 금액 입력칸은 숫자만 받고 천 단위 쉼표를 붙인다. */
export function formatMoney(input: HTMLInputElement): void {
  const only = input.value.replace(/\D/g, '');
  input.value = only ? new Intl.NumberFormat('ko-KR').format(Number(only)) : '';
}

export function setMoney(input: HTMLInputElement, amount: number | null): void {
  input.value = amount === null ? '' : String(amount);
  formatMoney(input);
}
