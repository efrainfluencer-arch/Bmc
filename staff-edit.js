// Editor completo de jogador (equipe): Nick, Tiers por modo, dispositivo, status, cargos e posição.
import { collection, doc, getDocs, writeBatch, updateDoc, deleteField } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const MODOS = ["BedFight", "Build UHC", "Mid Fight", "NodeBuff", "SkyWars", "Sumo", "Survival Games"];
const TIERS = { splus: "HT1", s: "MT1", sminus: "LT1", aplus: "HT2", a: "MT2", aminus: "LT2", bplus: "HT3", b: "MT3", bminus: "LT3", cplus: "HT4", c: "MT4", cminus: "LT4", dplus: "HT5", d: "MT5", dminus: "LT5" };
const CARGOS = { owner: "Dono", admin: "Adm", mod: "Moderador", tester: "Tester", famous: "Famoso", media: "Média", helper: "Ajudante", vip: "VIP" };
const ALIAS = { moderador: "mod", famoso: "famous", "média": "media", ajudante: "helper", dono: "owner", adm: "admin" };
const norm = v => String(v ?? "").trim().toLowerCase();
const modeKey = v => norm(v).replace(/\s+/g, "");
const cargoKey = v => ALIAS[norm(v)] || norm(v);
const tierKey = v => {
    const t = norm(v).replace(/\s+/g, "").replace("+", "plus").replace("-", "minus");
    return TIERS[t] ? t : Object.keys(TIERS).find(k => TIERS[k].toLowerCase() === t) || "";
};
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const options = (map, selected) => Object.entries(map).map(([v, l]) => `<option value="${v}"${v === selected ? " selected" : ""}>${l}</option>`).join("");

async function renameEverywhere(db, oldNick, newNick) {
    const falhas = [];
    try {
        const snap = await getDocs(collection(db, "profiles"));
        for (const item of snap.docs) {
            const data = item.data();
            if (norm(data.nick || data.minecraftNick) === norm(oldNick)) await updateDoc(doc(db, "profiles", item.id), { nick: newNick, nickLower: norm(newNick) });
        }
    } catch (error) { console.error(error); falhas.push("perfil do Discord"); }
    try {
        const snap = await getDocs(collection(db, "bmcAllTimeRankings"));
        for (const item of snap.docs) {
            const data = item.data(), patch = {};
            for (const campo of ["players", "draftPlayers"]) {
                if (!data[campo]?.some(p => norm(p.nick) === norm(oldNick))) continue;
                patch[campo] = data[campo].map(p => norm(p.nick) === norm(oldNick) ? { ...p, nick: newNick } : p);
            }
            if (Object.keys(patch).length) await updateDoc(doc(db, "bmcAllTimeRankings", item.id), patch);
        }
    } catch (error) { console.error(error); falhas.push("All Time"); }
    return falhas;
}

export async function abrirEditorJogador(db, nick, { ajustarPosicao } = {}) {
    let snapshot;
    try { snapshot = await getDocs(collection(db, "players")); }
    catch (error) { alert("Não foi possível abrir o editor: " + error.message); return; }
    const todos = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    const meus = todos.filter(p => norm(p.nome) === norm(nick));
    if (!meus.length) { alert("Esse jogador não tem registro no ranking atual."); return; }

    const tags = meus.flatMap(p => [...(p.cargos || []), p.discordTag]).filter(t => t && norm(t) !== "none");
    const cargos = new Set(tags.map(cargoKey).filter(c => CARGOS[c]));
    // O nome da conta do Discord é guardado no mesmo campo: preserve-o.
    const contaDiscord = meus.map(p => p.discordTag).find(t => t && norm(t) !== "none" && !CARGOS[cargoKey(t)]) || "";
    const aposentado = p => ["inactive", "inativo"].includes(norm(p.status)) || p.ativo === false;
    const modoAposentado = modo => meus.some(p => modeKey(p.modo) === modeKey(modo) && aposentado(p));
    const registro = modo => meus.find(p => modeKey(p.modo) === modeKey(modo));

    const dialog = document.createElement("dialog");
    dialog.className = "bmc-editor";
    dialog.innerHTML = `<form method="dialog">
        <h3>Editar jogador</h3>
        <label>Nick<input name="nick" maxlength="32" required value="${esc(meus[0].nome)}"></label>
        <fieldset><legend>Cargos</legend>${Object.entries(CARGOS).map(([v, l]) => `<label class="bmc-check"><input type="checkbox" name="cargo" value="${v}"${cargos.has(v) ? " checked" : ""}>${l}</label>`).join("")}</fieldset>
        ${MODOS.map((modo, i) => { const r = registro(modo); return `<div class="bmc-mode" data-i="${i}">
            <strong>${modo}</strong>
            <select name="tier" aria-label="Tier de ${modo}"><option value="">Sem tier</option>${options(TIERS, tierKey(r?.tier))}</select>
            <select name="device" aria-label="Dispositivo de ${modo}">${options({ mobile: "Mobile", pc: "PC", controller: "Controle" }, r?.dispositivo || meus[0].dispositivo || "mobile")}</select>
            <input name="pos" type="number" min="1" placeholder="Pos." aria-label="Posição em ${modo}" value="${esc(r?.posicao)}">
            <label class="bmc-check bmc-retired"><input type="checkbox" name="aposentado"${modoAposentado(modo) ? " checked" : ""}>Aposentado neste modo</label>
        </div>`; }).join("")}
        <div class="bmc-editor-actions">
            ${ajustarPosicao ? '<button type="button" data-a="pos">Desempatar posição</button>' : ""}
            <button type="button" data-a="cancel">Cancelar</button>
            <button type="button" data-a="save" class="principal">Salvar</button>
        </div></form>`;
    document.body.appendChild(dialog);
    dialog.addEventListener("close", () => dialog.remove());
    dialog.showModal();

    dialog.addEventListener("click", async event => {
        const acao = event.target.dataset?.a;
        if (!acao) return;
        if (acao === "cancel") return dialog.close();
        if (acao === "pos") { dialog.close(); return ajustarPosicao(); }
        const form = dialog.querySelector("form");
        const novoNick = form.elements.nick.value.trim();
        if (!novoNick) return alert("Digite o Nick.");
        const renomeou = novoNick !== meus[0].nome;
        if (norm(novoNick) !== norm(nick) && todos.some(p => norm(p.nome) === norm(novoNick))) return alert("Já existe um jogador com esse Nick.");
        const marcados = [...form.querySelectorAll("[name=cargo]:checked")].map(c => c.value);
        const comum = { nome: novoNick, cargos: marcados, discordTag: contaDiscord || marcados[0] || "none" };
        const batch = writeBatch(db);
        const apagar = [];
        dialog.querySelectorAll(".bmc-mode").forEach(linha => {
            const modo = MODOS[Number(linha.dataset.i)];
            const atual = registro(modo);
            const tier = linha.querySelector("[name=tier]").value;
            const dados = { ...comum, dispositivo: linha.querySelector("[name=device]").value, posicao: linha.querySelector("[name=pos]").value, tier, atualizadoEm: new Date(),
                status: linha.querySelector("[name=aposentado]").checked ? "inactive" : "active", ativo: deleteField() };
            if (atual && tier) batch.update(doc(db, "players", atual.id), dados);
            else if (atual && atual.tier && tierKey(atual.tier)) apagar.push({ atual, modo });
            else if (!atual && tier) {
                const { ativo, ...novo } = dados;
                batch.set(doc(collection(db, "players")), { ...novo, modo, discordId: meus.find(p => p.discordId)?.discordId || "", criadoEm: new Date() });
            }
        });
        // Registros repetidos ou de modos antigos também acompanham o Nick, o status e os cargos.
        meus.filter(p => !MODOS.some(m => registro(m)?.id === p.id)).forEach(p => {
            // Repetidos de um modo seguem a caixa daquele modo; modos antigos mantêm o status que tinham.
            const i = MODOS.findIndex(m => modeKey(m) === modeKey(p.modo));
            const caixa = i < 0 ? null : dialog.querySelector(`.bmc-mode[data-i="${i}"] [name=aposentado]`);
            batch.update(doc(db, "players", p.id), caixa ? { ...comum, status: caixa.checked ? "inactive" : "active", ativo: deleteField() } : comum);
        });
        if (apagar.length && !confirm(`Remover a Tier de: ${apagar.map(a => a.modo).join(", ")}?`)) return;
        apagar.forEach(a => batch.delete(doc(db, "players", a.atual.id)));
        event.target.disabled = true;
        try {
            await batch.commit();
            const falhas = renomeou ? await renameEverywhere(db, meus[0].nome, novoNick) : [];
            dialog.close();
            alert(falhas.length ? `Salvo, mas o Nick não foi trocado em: ${falhas.join(", ")} (verifique as regras do Firestore).` : "Jogador atualizado.");
        } catch (error) {
            event.target.disabled = false;
            alert("Não foi possível salvar: " + error.message);
        }
    });
}
