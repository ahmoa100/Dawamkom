// Supply the eligible directory when a comment is first tagged.
export function attachTicketMentions(field, loadChoices, displayName, {searchDirectory=false}={}) {
  const anchor = document.createElement('div');
  anchor.className = 'ticket-mention-anchor';
  const label = field.closest('label') ?? field;
  label.before(anchor);
  const menu = document.createElement('div');
  menu.className = 'ticket-mention-list';
  menu.hidden = true;
  anchor.append(label, menu);
  const selected = new Map();
  let choices, revision = 0;
  function close() {
    revision++;
    menu.hidden = true;
  }
  field.addEventListener('input', async () => {
    close();
    const current = revision;
    const caret = field.selectionStart;
    const match = field.value.slice(0, caret).match(/(?:^|[\s،,؛;:(])@([^@\n]*)$/u);
    if (!match || !field.matches(':focus')) return;
    if(searchDirectory){
      await new Promise(resolve=>setTimeout(resolve,150));
      if(current!==revision)return;
    }else choices ??= Promise.resolve().then(loadChoices);
    let people;
    try { people = await (searchDirectory?loadChoices(match[1]):choices); } catch { choices = undefined; return; }
    if (current !== revision || !field.isConnected || field.selectionStart !== caret) return;
    menu.replaceChildren();
    for (const person of people) {
      const name = displayName(person);
      if (!name || (!searchDirectory&&!name.toLowerCase().includes(match[1].toLowerCase()))) continue;
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.className = 'button secondary compact';
      choice.textContent = name;
      choice.onpointerdown = event => event.preventDefault();
      choice.onclick = () => {
        const token = '@' + name;
        selected.set(person.id, token);
        field.setRangeText(token + ' ', caret - match[1].length - 1, caret, 'end');
        close();
        field.focus();
      };
      menu.append(choice);
    }
    menu.hidden = !menu.childElementCount;
  });
  anchor.addEventListener('focusout', event => {
    if (!anchor.contains(event.relatedTarget)) close();
  });
  anchor.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close();
      field.focus();
    }
  });
  return () => [...selected].filter(([, token]) => field.value.includes(token)).map(([id]) => id);
}
