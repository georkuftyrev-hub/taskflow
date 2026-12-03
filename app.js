"use strict";

const STORAGE_KEY = "taskflow-data-v1";
const DEFAULT_NICKNAME = "Александр";
const PROJECT_COLORS = ["violet", "peach", "mint", "blue", "yellow"];
const PRIORITIES = {
  high: { label: "Высокий", className: "priority-high", order: 0 },
  medium: { label: "Обычный", className: "priority-medium", order: 1 },
  low: { label: "Низкий", className: "priority-low", order: 2 }
};

const dateKey = (date = new Date()) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
const shiftDate = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dateKey(date);
};
const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  if (value === dateKey()) return "Сегодня";
  if (value === shiftDate(1)) return "Завтра";
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" }).format(date).replace(".", "");
};
const normalizeNickname = (value) => String(value ?? "").normalize("NFC").trim();
const isValidNickname = (value) => {
  const nickname = normalizeNickname(value);
  return nickname.length >= 2 && nickname.length <= 24 && /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(nickname);
};

function seedData() {
  const projects = [
    { id: uid(), name: "Личный бренд", description: "Делюсь тем, что создаю и во что верю.", color: "violet", createdAt: Date.now() - 172800000 },
    { id: uid(), name: "Здоровые привычки", description: "Больше энергии и внимания к себе.", color: "mint", createdAt: Date.now() - 86400000 },
    { id: uid(), name: "Идеи на потом", description: "Для всего, что хочется однажды попробовать.", color: "peach", createdAt: Date.now() }
  ];
  const tasks = [
    { id: uid(), title: "Собрать идеи для новой публикации", notes: "Записать первые мысли и примеры.", projectId: projects[0].id, dueDate: shiftDate(0), priority: "high", completed: false, createdAt: Date.now() - 600000 },
    { id: uid(), title: "Выделить 20 минут на прогулку", notes: "", projectId: projects[1].id, dueDate: shiftDate(0), priority: "low", completed: false, createdAt: Date.now() - 1200000 },
    { id: uid(), title: "Подумать над темой следующего проекта", notes: "", projectId: projects[2].id, dueDate: shiftDate(1), priority: "medium", completed: false, createdAt: Date.now() - 1800000 },
    { id: uid(), title: "Составить план на неделю", notes: "Оставить место для отдыха.", projectId: projects[0].id, dueDate: shiftDate(-1), priority: "medium", completed: true, completedAt: Date.now() - 86400000, createdAt: Date.now() - 86400000 }
  ];
  return { projects, tasks, nickname: DEFAULT_NICKNAME, theme: "light" };
}

function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return { data: seedData(), corrupted: false };
  try {
    const data = JSON.parse(saved);
    if (!data || !Array.isArray(data.projects) || !Array.isArray(data.tasks)) throw new Error("Invalid saved data");
    data.projects = data.projects.filter((project) => project && typeof project.id === "string" && typeof project.name === "string");
    data.tasks = data.tasks.filter((task) => task && typeof task.id === "string" && typeof task.title === "string");
    data.nickname = isValidNickname(data.nickname) ? normalizeNickname(data.nickname) : DEFAULT_NICKNAME;
    data.theme = data.theme === "dark" ? "dark" : "light";
    return { data, corrupted: false };
  } catch {
    return { data: { projects: [], tasks: [], nickname: DEFAULT_NICKNAME, theme: "light" }, corrupted: true };
  }
}

const loaded = loadData();
let data = loaded.data;
let currentView = "dashboard";
let taskStatus = "all";
let projectFilter = null;
let activeMenu = null;
let toastTimer;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const modalBackdrop = $("#modal-backdrop");
const taskForm = $("#task-form");
const projectForm = $("#project-form");
const profileForm = $("#profile-form");

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    showToast("Не удалось сохранить данные. Проверьте доступное место в браузере.");
    throw new Error("Taskflow could not save data to local storage");
  }
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  $("#toast-region").append(toast);
  window.setTimeout(() => toast.remove(), 3200);
}

function getProject(projectId) {
  return data.projects.find((project) => project.id === projectId);
}

function projectProgress(projectId) {
  const projectTasks = data.tasks.filter((task) => task.projectId === projectId);
  if (!projectTasks.length) return 0;
  return Math.round((projectTasks.filter((task) => task.completed).length / projectTasks.length) * 100);
}

function setView(view, projectId = null) {
  currentView = view;
  projectFilter = projectId;
  $$(".view").forEach((section) => section.classList.toggle("active", section.id === `${view}-view`));
  $$(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.view === view));
  const labels = { dashboard: "Главная", tasks: projectId ? (getProject(projectId)?.name || "Все задачи") : "Все задачи", projects: "Проекты" };
  $("#breadcrumb-current").textContent = labels[view] || "Главная";
  $("#sidebar").classList.remove("open");
  activeMenu = null;
  render();
}

function renderSidebar() {
  const projectNav = $("#project-nav");
  projectNav.innerHTML = data.projects.slice().sort((a, b) => a.createdAt - b.createdAt).map((project) => `
    <button class="project-nav-item" type="button" data-project-id="${escapeHtml(project.id)}" title="${escapeHtml(project.name)}">
      <span class="project-dot ${PROJECT_COLORS.includes(project.color) ? project.color : "violet"}"></span><span>${escapeHtml(project.name)}</span>
    </button>`).join("");
  $("#sidebar-task-count").textContent = data.tasks.filter((task) => !task.completed).length;
}

function taskMarkup(task, compact = false) {
  const project = getProject(task.projectId);
  const priority = PRIORITIES[task.priority] || PRIORITIES.medium;
  return `<article class="task-row ${task.completed ? "is-complete" : ""} ${compact ? "" : "task-page-card"}" data-task-id="${escapeHtml(task.id)}">
    <button class="task-check ${task.completed ? "checked" : ""}" type="button" data-action="toggle-task" aria-label="${task.completed ? "Отметить невыполненной" : "Отметить выполненной"}">${task.completed ? "✓" : ""}</button>
    <div class="task-copy">
      <span class="task-title">${escapeHtml(task.title)}</span>
      ${task.notes && !compact ? `<span class="task-note">${escapeHtml(task.notes)}</span>` : ""}
      <span class="task-meta">
        ${project ? `<span class="task-project-chip"><span class="project-dot ${PROJECT_COLORS.includes(project.color) ? project.color : "violet"}"></span>${escapeHtml(project.name)}</span>` : ""}
        <span class="task-due">${task.completed ? "Выполнена" : formatDate(task.dueDate)}</span>
      </span>
    </div>
    <span class="task-priority ${priority.className}">${priority.label}</span>
    <span class="task-more">
      <button class="icon-button tiny" type="button" data-action="task-menu" aria-label="Действия с задачей" aria-expanded="${activeMenu === `task-${task.id}`}">···</button>
      ${activeMenu === `task-${task.id}` ? `<span class="task-more-menu">
        <button type="button" data-action="edit-task">Редактировать</button>
        <button type="button" class="danger" data-action="delete-task">Удалить</button>
      </span>` : ""}
    </span>
  </article>`;
}

function emptyState(title, message, actionLabel = "", action = "") {
  return `<div class="empty-state"><span class="empty-state-icon" aria-hidden="true">✳</span><strong>${title}</strong><p>${message}</p>${actionLabel ? `<button class="button button-primary" type="button" data-action="${action}">＋ ${actionLabel}</button>` : ""}</div>`;
}

function renderDashboard() {
  const today = dateKey();
  const todayTasks = data.tasks.filter((task) => task.dueDate === today && !task.completed).sort((a, b) => (PRIORITIES[a.priority]?.order ?? 1) - (PRIORITIES[b.priority]?.order ?? 1));
  const dueCount = data.tasks.filter((task) => task.dueDate === today).length;
  const completedTodayOrWeek = data.tasks.filter((task) => task.completed && (task.completedAt || task.createdAt) >= Date.now() - 7 * 86400000).length;
  const todayCompleted = data.tasks.filter((task) => task.completed && task.dueDate === today).length;
  const progress = dueCount ? Math.round((todayCompleted / dueCount) * 100) : 0;
  $("#today-count").textContent = todayTasks.length;
  $("#today-hint").textContent = todayTasks.length ? `${todayTasks.length === 1 ? "Одна задача" : `${todayTasks.length} ${todayTasks.length < 5 ? "задачи" : "задач"}`} — тебе по силам` : "Всё под контролем";
  $("#week-count").textContent = completedTodayOrWeek;
  $("#active-project-count").textContent = data.projects.length;
  $("#progress-value").textContent = progress;
  $("#progress-bar").style.width = `${progress}%`;
  $("#today-task-list").innerHTML = todayTasks.length ? todayTasks.slice(0, 5).map((task) => taskMarkup(task, true)).join("") : emptyState("День свободен для нового", "Добавь задачу, если появится что-то важное.", "Добавить задачу", "new-task");

  const projects = data.projects.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 4);
  $("#dashboard-project-list").innerHTML = projects.length ? projects.map((project) => {
    const count = data.tasks.filter((task) => task.projectId === project.id).length;
    return `<button class="project-card-mini" type="button" data-project-id="${escapeHtml(project.id)}">
      <span class="project-color ${PROJECT_COLORS.includes(project.color) ? project.color : "violet"}"></span>
      <span class="project-mini-copy"><strong>${escapeHtml(project.name)}</strong><small>${count} ${count === 1 ? "задача" : count > 1 && count < 5 ? "задачи" : "задач"}</small></span>
      <span class="project-mini-percent">${projectProgress(project.id)}%</span>
    </button>`;
  }).join("") : emptyState("Всё начинается с идеи", "Создай проект, чтобы собрать связанные задачи в одном месте.", "Новый проект", "new-project");
}

function renderTasks() {
  const query = $("#global-search").value.trim().toLocaleLowerCase("ru");
  const sortBy = $("#sort-select").value;
  let tasks = data.tasks.filter((task) => {
    const projectName = getProject(task.projectId)?.name || "";
    const matchesSearch = !query || `${task.title} ${task.notes} ${projectName}`.toLocaleLowerCase("ru").includes(query);
    const matchesStatus = taskStatus === "all" || (taskStatus === "active" ? !task.completed : task.completed);
    const matchesProject = !projectFilter || task.projectId === projectFilter;
    return matchesSearch && matchesStatus && matchesProject;
  });
  tasks = tasks.slice().sort((a, b) => {
    if (sortBy === "priority") return (PRIORITIES[a.priority]?.order ?? 1) - (PRIORITIES[b.priority]?.order ?? 1) || a.dueDate.localeCompare(b.dueDate);
    if (sortBy === "created") return b.createdAt - a.createdAt;
    return Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate);
  });
  $("#all-task-count").textContent = data.tasks.length;
  $("#all-task-list").innerHTML = tasks.length ? tasks.map((task) => taskMarkup(task, false)).join("") : `<div class="empty-page">${emptyState(query ? "Ничего не нашлось" : "Здесь появятся твои задачи", query ? "Попробуй изменить запрос или очистить поиск." : "Запиши первый маленький шаг — и начни.", query ? "" : "Новая задача", "new-task")}</div>`;
}

function renderProjects() {
  const projects = data.projects.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const cards = projects.map((project) => {
    const projectTasks = data.tasks.filter((task) => task.projectId === project.id);
    const progress = projectProgress(project.id);
    const color = PROJECT_COLORS.includes(project.color) ? project.color : "violet";
    return `<article class="project-full-card color-${color}">
      <button class="project-card-open" type="button" data-project-id="${escapeHtml(project.id)}" aria-label="Открыть задачи проекта ${escapeHtml(project.name)}"></button>
      <div class="project-card-top"><span class="project-color ${color}"></span><span class="task-more">
        <button class="icon-button" type="button" data-action="project-menu" aria-label="Действия с проектом" aria-expanded="${activeMenu === `project-${project.id}`}">···</button>
        ${activeMenu === `project-${project.id}` ? `<span class="project-actions-menu"><button type="button" data-action="edit-project">Редактировать</button><button type="button" class="danger" data-action="delete-project">Удалить</button></span>` : ""}
      </span></div>
      <h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.description || "Небольшие шаги к большой идее.")}</p>
      <div class="project-progress-meta"><span>${projectTasks.filter((task) => task.completed).length} из ${projectTasks.length} задач</span><span>${progress}%</span></div>
      <div class="project-progress-track"><span style="width:${progress}%"></span></div>
    </article>`;
  }).join("");
  $("#all-projects-list").innerHTML = `${cards}<button class="add-project-card" type="button" data-action="new-project"><span>＋</span><span>Создать новый проект</span></button>`;
}

function render() {
  applyTheme(data.theme);
  renderUser();
  renderSidebar();
  renderDashboard();
  renderTasks();
  renderProjects();
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  const label = isDark ? "Включить светлую тему" : "Включить тёмную тему";
  $("#theme-toggle").setAttribute("aria-label", label);
  $("#theme-toggle").title = label;
  $("#theme-icon").textContent = isDark ? "☀" : "☾";
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.setAttribute("content", isDark ? "#1b1a25" : "#f5f4f1");
}

function renderUser() {
  const nickname = isValidNickname(data.nickname) ? normalizeNickname(data.nickname) : DEFAULT_NICKNAME;
  const initial = Array.from(nickname)[0]?.toLocaleUpperCase("ru") || "А";
  $("#greeting-name").textContent = nickname;
  $("#profile-name").textContent = nickname;
  $("#profile-avatar").textContent = initial;
  $("#header-avatar").textContent = initial;
}

function openModal(type, item = null) {
  const isProfile = type === "profile";
  const isProject = type === "project";
  $("#modal-eyebrow").textContent = isProfile ? "ТВОЙ ПРОФИЛЬ" : isProject ? "НОВЫЙ ШАГ К ЦЕЛИ" : "МАЛЕНЬКИЙ ШАГ";
  $("#modal-title").textContent = isProfile ? "Изменить никнейм" : item ? (isProject ? "Редактировать проект" : "Редактировать задачу") : (isProject ? "Новый проект" : "Новая задача");
  $("#modal-subtitle").textContent = isProfile ? "Выбери, как к тебе обращаться в Taskflow." : isProject ? "Дай своей идее имя и место для роста." : "Запиши то, что важно, а остальное мы разложим по полочкам.";
  taskForm.hidden = isProfile || isProject;
  projectForm.hidden = !isProject;
  profileForm.hidden = !isProfile;
  if (isProfile) {
    profileForm.reset();
    profileForm.elements.nickname.value = data.nickname || DEFAULT_NICKNAME;
    profileForm.elements.nickname.setCustomValidity("");
  } else if (isProject) {
    projectForm.reset();
    projectForm.elements.id.value = item?.id || "";
    projectForm.elements.name.value = item?.name || "";
    projectForm.elements.description.value = item?.description || "";
    const color = PROJECT_COLORS.includes(item?.color) ? item.color : "violet";
    const colorChoice = projectForm.querySelector(`input[name="color"][value="${color}"]`);
    if (colorChoice) colorChoice.checked = true;
    $("#project-submit").innerHTML = `${item ? "Сохранить изменения" : "Создать проект"} <span aria-hidden="true">→</span>`;
  } else {
    taskForm.reset();
    taskForm.elements.id.value = item?.id || "";
    taskForm.elements.title.value = item?.title || "";
    taskForm.elements.notes.value = item?.notes || "";
    taskForm.elements.projectId.value = item?.projectId || "";
    taskForm.elements.dueDate.value = item?.dueDate || dateKey();
    taskForm.elements.priority.value = item?.priority || "medium";
    $("#task-submit").innerHTML = `${item ? "Сохранить изменения" : "Добавить задачу"} <span aria-hidden="true">→</span>`;
  }
  if (!isProfile) {
    $("#task-project-select").innerHTML = `<option value="">Без проекта</option>${data.projects.map((project) => `<option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>`).join("")}`;
    if (!isProject) taskForm.elements.projectId.value = item?.projectId || "";
  }
  modalBackdrop.hidden = false;
  document.body.style.overflow = "hidden";
  const focusForm = isProfile ? profileForm : isProject ? projectForm : taskForm;
  const focusSelector = isProfile ? "#nickname-input" : isProject ? 'input[name="name"]' : 'input[name="title"]';
  window.setTimeout(() => $(focusSelector, focusForm).focus(), 0);
}

function closeModal() {
  modalBackdrop.hidden = true;
  document.body.style.overflow = "";
}

function deleteTask(task) {
  if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
  data.tasks = data.tasks.filter((item) => item.id !== task.id);
  activeMenu = null;
  persist();
  render();
  showToast("Задача удалена.");
}

function deleteProject(project) {
  if (!window.confirm(`Удалить проект «${project.name}»? Связанные задачи останутся без проекта.`)) return;
  data.projects = data.projects.filter((item) => item.id !== project.id);
  data.tasks = data.tasks.map((task) => task.projectId === project.id ? { ...task, projectId: "" } : task);
  activeMenu = null;
  if (projectFilter === project.id) setView("tasks");
  persist();
  render();
  showToast("Проект удалён.");
}

function handleAction(button) {
  const action = button.dataset.action;
  const taskElement = button.closest("[data-task-id]");
  const task = taskElement ? data.tasks.find((item) => item.id === taskElement.dataset.taskId) : null;
  const projectElement = button.closest(".project-full-card");
  const projectId = projectElement?.querySelector(".project-card-open")?.dataset.projectId;
  const project = projectId ? getProject(projectId) : null;
  if (action === "new-task") openModal("task");
  else if (action === "new-project") openModal("project");
  else if (action === "edit-profile") openModal("profile");
  else if (action === "toggle-task" && task) {
    task.completed = !task.completed;
    task.completedAt = task.completed ? Date.now() : null;
    persist();
    render();
  } else if (action === "edit-task" && task) { activeMenu = null; openModal("task", task); }
  else if (action === "delete-task" && task) deleteTask(task);
  else if (action === "task-menu" && task) { activeMenu = activeMenu === `task-${task.id}` ? null : `task-${task.id}`; render(); }
  else if (action === "project-menu" && project) { activeMenu = activeMenu === `project-${project.id}` ? null : `project-${project.id}`; render(); }
  else if (action === "edit-project" && project) { activeMenu = null; openModal("project", project); }
  else if (action === "delete-project" && project) deleteProject(project);
}

taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!taskForm.reportValidity()) return;
  const formData = new FormData(taskForm);
  const id = formData.get("id");
  const existing = data.tasks.find((task) => task.id === id);
  const task = {
    id: id || uid(),
    title: String(formData.get("title")).trim(),
    notes: String(formData.get("notes")).trim(),
    projectId: String(formData.get("projectId") || ""),
    dueDate: String(formData.get("dueDate")),
    priority: PRIORITIES[formData.get("priority")] ? String(formData.get("priority")) : "medium",
    completed: existing?.completed || false,
    completedAt: existing?.completedAt || null,
    createdAt: existing?.createdAt || Date.now()
  };
  if (!task.title) return;
  if (existing) data.tasks = data.tasks.map((item) => item.id === id ? task : item);
  else data.tasks.push(task);
  persist();
  closeModal();
  render();
  showToast(existing ? "Изменения сохранены." : "Задача добавлена.");
});

projectForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!projectForm.reportValidity()) return;
  const formData = new FormData(projectForm);
  const id = formData.get("id");
  const existing = data.projects.find((project) => project.id === id);
  const project = {
    id: id || uid(),
    name: String(formData.get("name")).trim(),
    description: String(formData.get("description")).trim(),
    color: PROJECT_COLORS.includes(formData.get("color")) ? String(formData.get("color")) : "violet",
    createdAt: existing?.createdAt || Date.now()
  };
  if (!project.name) return;
  if (existing) data.projects = data.projects.map((item) => item.id === id ? project : item);
  else data.projects.push(project);
  persist();
  closeModal();
  render();
  showToast(existing ? "Проект обновлён." : "Проект создан.");
});

profileForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = profileForm.elements.nickname;
  const nickname = normalizeNickname(input.value);
  input.setCustomValidity(isValidNickname(nickname) ? "" : "Используй 2–24 символа: буквы, цифры, пробел, точку, дефис или подчёркивание.");
  if (!profileForm.reportValidity()) return;
  data.nickname = nickname;
  persist();
  closeModal();
  render();
  showToast("Никнейм обновлён.");
});

document.addEventListener("click", (event) => {
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) { handleAction(actionButton); return; }
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) { setView(viewButton.dataset.view); return; }
  const projectButton = event.target.closest("[data-project-id]");
  if (projectButton) { setView("tasks", projectButton.dataset.projectId); return; }
  if (activeMenu && !event.target.closest(".task-more")) { activeMenu = null; render(); }
});

$$(".filter-tab").forEach((button) => button.addEventListener("click", () => {
  taskStatus = button.dataset.status;
  $$(".filter-tab").forEach((tab) => tab.classList.toggle("active", tab === button));
  renderTasks();
}));
$("#sort-select").addEventListener("change", renderTasks);
$("#global-search").addEventListener("input", () => { if (currentView === "tasks") renderTasks(); });
$("#global-search").addEventListener("keydown", (event) => {
  if (event.key === "Enter") setView("tasks", projectFilter);
  if (event.key === "Escape") { event.currentTarget.value = ""; renderTasks(); }
});
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    $("#global-search").focus();
  }
  if (event.key === "Escape" && !modalBackdrop.hidden) closeModal();
});
$("#mobile-menu").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
$("#modal-close").addEventListener("click", closeModal);
$("#modal-cancel").addEventListener("click", closeModal);
$("#project-cancel").addEventListener("click", closeModal);
$("#profile-cancel").addEventListener("click", closeModal);
$("#nickname-input").addEventListener("input", (event) => event.currentTarget.setCustomValidity(""));
$("#theme-toggle").addEventListener("click", () => {
  data.theme = data.theme === "dark" ? "light" : "dark";
  applyTheme(data.theme);
  persist();
});
modalBackdrop.addEventListener("click", (event) => { if (event.target === modalBackdrop) closeModal(); });
$("#quick-add-project").addEventListener("click", () => openModal("project"));
$("#panel-add-project").addEventListener("click", () => openModal("project"));

const now = new Date();
$("#topbar-date").textContent = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", weekday: "short" }).format(now);
$("#today-label").textContent = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" }).format(now).toLocaleUpperCase("ru");
render();
if (loaded.corrupted) showToast("Не удалось прочитать сохранённые данные. Начните заново — новые изменения сохранятся автоматически.");
