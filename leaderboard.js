import { abrirEditorJogador } from "./staff-edit.js";
import { initializeApp } from
"https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
    getFirestore,
    collection,
    onSnapshot,
    doc,
    getDoc,
    updateDoc
} from
"https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
    getAuth,
    onAuthStateChanged
} from
"https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";


/* =========================================
   FIREBASE
========================================= */

const firebaseConfig = {

    apiKey:
        "AIzaSyDhsV1GJeEvBGBAQmcUXQ8FDcAOXus4DP0",

    authDomain:
        "bmc-ranking.firebaseapp.com",

    projectId:
        "bmc-ranking",

    storageBucket:
        "bmc-ranking.firebasestorage.app",

    messagingSenderId:
        "81111080222",

    appId:
        "1:81111080222:web:3370c3289ab07b83493d0f"

};


const app =
    initializeApp(firebaseConfig);

const db =
    getFirestore(app);

const auth =
    getAuth(app);


/* =========================================
   VARIÁVEIS
========================================= */

let players = [];
let playersRaw = [];            // todos os registros (sem filtro de dispositivo)
let filtroDispositivo = "mobile"; // mobile (padrão), pc ou controller

let filtroBusca = "";

let filtroCargo = "todos";
let filtroStatus = "todos"; // padrão: ativos e aposentados

let filtroModo = "overall";

let usuarioAtual = null;

let podeEditarPosicoes = false;
let podeEditarTudo = false;
let bmcSkins = {};


/* =========================================
   BÔNUS DE POSIÇÃO
   SOMENTE MODOS ESPECÍFICOS
========================================= */

const BONUS_POSICAO_TIER = {

    1: 3,

    2: 2,

    3: 1

};


/* =========================================
   MODOS DO BMC
========================================= */

const MODOS = [

    "BedFight",
    "Build UHC",
    "Mid Fight",
    "NodeBuff",
    "SkyWars",
    "Sumo",
    "Survival Games"

];


/* =========================================
   ORDEM DAS TIERS
========================================= */

const ORDEM_TIER = {

    __proto__: null,

    splus: 1,
    s: 2,
    sminus: 3,

    aplus: 4,
    a: 5,
    aminus: 6,

    bplus: 7,
    b: 8,
    bminus: 9,

    cplus: 10,
    c: 11,
    cminus: 12,

    dplus: 13,
    d: 14,
    dminus: 15

};


/* =========================================
   FIREBASE — CARREGAR PLAYERS
========================================= */

/* =========================================
   TELA DE CARREGAMENTO
   Fica na frente do ranking até os jogadores chegarem do Firebase.
========================================= */

const bmcLoaderStart = Date.now();
const bmcLoaderSlow = setTimeout(() => {
    const hint = document.getElementById("bmc-loader-hint");
    if (hint) { hint.hidden = false; hint.textContent = "Está demorando mais que o normal..."; }
}, 8000);
const bmcLoaderFail = setTimeout(() => bmcLoaderError("Não conseguimos carregar o ranking. Verifique sua conexão e tente de novo."), 25000);

// Barra de progresso: avança até 90% enquanto espera e fecha em 100% quando o ranking chega.
let bmcProgress = 8;
function bmcSetProgress(value) {
    bmcProgress = value;
    const fill = document.getElementById("bmc-loader-fill");
    const pct = document.getElementById("bmc-loader-pct");
    const stage = document.getElementById("bmc-loader-stage");
    if (fill) fill.style.transform = `scaleX(${value / 100})`;
    if (pct) pct.textContent = `${value}%`;
    if (stage) stage.textContent = value < 35 ? "Conectando" : value < 100 ? "Buscando os jogadores" : "Tudo pronto";
}
const bmcProgressTimer = setInterval(() => bmcSetProgress(Math.min(90, bmcProgress + Math.ceil((90 - bmcProgress) / 10))), 250);

function bmcHideLoader() {
    const loader = document.getElementById("bmc-loader");
    clearTimeout(bmcLoaderSlow);
    clearTimeout(bmcLoaderFail);
    if (!loader || loader.classList.contains("is-hidden")) return;
    clearInterval(bmcProgressTimer);
    bmcSetProgress(100);
    // mostra a tela por pelo menos meio segundo para não "piscar"
    const wait = Math.max(0, 500 - (Date.now() - bmcLoaderStart));
    setTimeout(() => {
        loader.classList.add("is-hidden");
        document.body.classList.remove("is-loading");
        setTimeout(() => loader.remove(), 500);
    }, wait);
}

function bmcLoaderError(message) {
    const hint = document.getElementById("bmc-loader-hint");
    const retry = document.getElementById("bmc-loader-retry");
    const loader = document.getElementById("bmc-loader");
    if (!loader || loader.classList.contains("is-hidden")) return;
    clearInterval(bmcProgressTimer);
    loader.classList.add("has-error");
    if (hint) { hint.hidden = false; hint.textContent = message; }
    if (retry) { retry.hidden = false; retry.onclick = () => location.reload(); }
}

/* =========================================
   FILTRO DE DISPOSITIVO
   Mostra só os registros do dispositivo escolhido (Mobile, PC ou Controle).
========================================= */

function bmcFilterByDevice(list) {
    if (filtroDispositivo === "todos") return list;
    return list.filter(p => bmcDeviceKey(p.dispositivo) === filtroDispositivo);
}

onSnapshot(

    collection(db, "players"),

    snapshot => {

        playersRaw =
            snapshot.docs.map(
                docSnapshot => ({

                    id:
                        docSnapshot.id,

                    ...docSnapshot.data()

                })
            );

        players = bmcFilterByDevice(playersRaw);


        aplicarFiltros();

        bmcHideLoader();

    },

    error => {

        console.error(
            "Erro ao carregar players:",
            error
        );

        bmcLoaderError("Não foi possível carregar o ranking agora. Tente de novo em instantes.");

    }

);


/* =========================================
   VERIFICAR USUÁRIO
========================================= */

onAuthStateChanged(

    auth,

    async user => {

        usuarioAtual = user;

        podeEditarPosicoes = false;
        podeEditarTudo = false;


        if (!user) {

            console.log(
                "Nenhum usuário logado."
            );

            aplicarFiltros();

            return;

        }


        console.log(
            "Usuário logado:",
            user.email
        );


        try {

            const userRef =
                doc(
                    db,
                    "users",
                    user.uid
                );


            const userSnap =
                await getDoc(
                    userRef
                );


            if (
                userSnap.exists()
            ) {

                const dados =
                    userSnap.data();


                const role =
                    dados.role;

                podeEditarTudo = role === "staff";


                if (
                    role === "tester" ||
                    role === "staff"
                ) {

                    podeEditarPosicoes =
                        true;

                }

            }


            console.log(
                "Pode editar posições:",
                podeEditarPosicoes
            );


        } catch (error) {

            console.error(
                "Erro ao verificar cargo:",
                error
            );

        }


        aplicarFiltros();

    }

);


/* =========================================
   SEGURANÇA — dados do banco nunca viram HTML
========================================= */

// Para texto e atributos entre aspas dentro de innerHTML.
function bmcEsc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// encodeURIComponent lança erro com meio par Unicode; troca só esse trecho por U+FFFD.
function bmcEncodeNick(nome) {
    return encodeURIComponent(String(nome).replace(/\p{Surrogate}/gu, "\uFFFD"));
}

// Substitui o antigo onerror embutido: tenta o avatar reserva uma única vez.
function bmcAvatarFallback(img, nome, size) {
    img?.addEventListener("error", () => {
        img.src = `https://minotar.net/avatar/${bmcEncodeNick(nome)}/${size}`;
    }, { once: true });
}


/* =========================================
   AVATAR
========================================= */

function getPlayerAvatar(
    player,
    size = 100
) {
    // Skin enviada pelo próprio jogador na página Perfil.
    const dono = (typeof bmcProfiles !== "undefined" ? bmcProfiles : []).find(p => normalizarNick(p.data.nick || p.data.minecraftNick) === normalizarNick(player.nome));
    if (dono && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(bmcSkins[dono.id] || "")) return bmcSkins[dono.id];


    if (
        player.avatarUrl
    ) {

        return player.avatarUrl;

    }


    return `https://tabavatars.net/avatar/?username=${bmcEncodeNick(
        player.nome || ""
    )}&platform=bedrock&size=${size}&type=helm`;

}


/* =========================================
   NOMES DAS TIERS
   Internamente o banco guarda a chave (splus, aminus...). Na tela aparece o nome novo: HT (high), MT (mid) e LT (low), de 5 a 1.
   Também aceita os nomes antigos (S+, A-...) e os novos (HT1, LT5...) para não quebrar dados antigos.
========================================= */
const BMC_TIER_NAMES = {
    __proto__: null,
    splus: "HT1", s: "MT1", sminus: "LT1",
    aplus: "HT2", a: "MT2", aminus: "LT2",
    bplus: "HT3", b: "MT3", bminus: "LT3",
    cplus: "HT4", c: "MT4", cminus: "LT4",
    dplus: "HT5", d: "MT5", dminus: "LT5"
};
const BMC_TIER_ALIASES = (() => {
    const aliases = Object.create(null);
    Object.entries(BMC_TIER_NAMES).forEach(([key, name]) => { aliases[name.toLowerCase()] = key; });
    [["s+", "splus"], ["s-", "sminus"], ["a+", "aplus"], ["a-", "aminus"], ["b+", "bplus"], ["b-", "bminus"],
     ["c+", "cplus"], ["c-", "cminus"], ["d+", "dplus"], ["d-", "dminus"]].forEach(([alias, key]) => { aliases[alias] = key; });
    return aliases;
})();

/* =========================================
   FORMATAR TIER
========================================= */

function formatTier(t) {

    if (!t)

        return "";

    const key = normalizarTier(t);

    return BMC_TIER_NAMES[key] || t.toString().toUpperCase();

}


/* =========================================
   NORMALIZAR TIER
   Devolve sempre a chave interna (splus, bminus...), usada nas classes de cor e na pontuação.
========================================= */

function normalizarTier(tier) {

    if (!tier)

        return "";

    const value = tier
        .toString()
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");

    return BMC_TIER_ALIASES[value] || value;

}


/* =========================================
   SISTEMA DE PONTOS (NOVO)
   Tabela oficial por tier. Sem bônus,
   sem multiplicadores.
========================================= */

function getPoints(tier) {

    const map = {

        __proto__: null,
        splus: 1000,
        s: 900,
        sminus: 800,

        aplus: 700,
        a: 600,
        aminus: 500,

        bplus: 400,
        b: 300,
        bminus: 200,

        cplus: 150,
        c: 100,
        cminus: 80,

        dplus: 60,
        d: 40,
        dminus: 20

    };


    return map[
        normalizarTier(tier)
    ] || 0;

}

/* =========================================
   TIER MÉDIA DO JOGADOR (OVERALL)
   Média apenas dos modos que possuem tier.
   O resultado é convertido para a tier mais
   próxima da tabela oficial de pontos.
========================================= */
function calcularTierMedia(modoTiers = {}) {
    const tiersValidas = Object.values(modoTiers || {})
        .map(normalizarTier)
        .filter(tier => getPoints(tier) > 0);

    if (!tiersValidas.length) return "";

    const media = Math.ceil(
        tiersValidas.reduce((soma, tier) => soma + getPoints(tier), 0) / tiersValidas.length
    );

    const tabela = [
        ["splus", 1000], ["s", 900], ["sminus", 800],
        ["aplus", 700], ["a", 600], ["aminus", 500],
        ["bplus", 400], ["b", 300], ["bminus", 200],
        ["cplus", 150], ["c", 100], ["cminus", 80],
        ["dplus", 60], ["d", 40], ["dminus", 20]
    ];

    // Em caso de empate exato entre duas tiers, fica com a tier superior.
    return tabela.reduce((melhor, atual) => {
        const distanciaAtual = Math.abs(media - atual[1]);
        const distanciaMelhor = Math.abs(media - melhor[1]);
        return distanciaAtual < distanciaMelhor ? atual : melhor;
    })[0];
}


/* =========================================
   PONTUAÇÃO GERAL
   Math.ceil(soma dos pontos dos modos / 7)
   Sempre divide por 7; modo sem tier vale 0.
========================================= */

const TOTAL_MODOS_PONTUACAO = 7;

function calcularPontuacaoGeral(somaPontos) {

    return Math.ceil(
        (Number(somaPontos) || 0) /
        TOTAL_MODOS_PONTUACAO
    );

}


/* =========================================
   BÔNUS DE ESPECIALISTA
   LEGADO — NÃO É MAIS USADO NA PONTUAÇÃO
   (mantido apenas como referência histórica)
========================================= */

function getEspecialistaBonus(
    tiers
) {

    let bonus = 0;


    tiers.forEach(
        tier => {

            tier =
                normalizarTier(
                    tier
                );


            if (
                tier === "splus"
            )

                bonus += 16;


            else if (
                tier === "s"
            )

                bonus += 13;


            else if (
                tier === "sminus"
            )

                bonus += 10;


            else if (
                tier === "aplus"
            )

                bonus += 6;


            else if (
                tier === "a"
            )

                bonus += 5;


            else if (
                tier === "aminus"
            )

                bonus += 4;

        }
    );


    return bonus;

}


/* =========================================
   PENALIDADE POR MUITOS MODOS
   LEGADO — NÃO É MAIS USADO NA PONTUAÇÃO
========================================= */

function getDiminishingMultiplier(
    totalModos
) {

    if (
        totalModos <= 2
    )

        return 1;


    if (
        totalModos === 3
    )

        return 0.95;


    if (
        totalModos === 4
    )

        return 0.90;


    if (
        totalModos === 5
    )

        return 0.85;


    if (
        totalModos >= 6
    )

        return 0.80;


    return 1;

}


/* =========================================
   OBTER POSIÇÃO SALVA
========================================= */

function getPosicaoSalva(
    player,
    modo
) {

    /*
       Formato atual:

       posicoes: {
           BedFight: 1,
           Sumo: 2
       }
    */

    if (
        player.posicoes &&
        typeof player.posicoes === "object"
    ) {

        const valor =
            player.posicoes[modo];


        if (
            valor !== undefined &&
            valor !== null
        ) {

            const numero =
                Number(valor);


            if (
                Number.isInteger(
                    numero
                )
            ) {

                return numero;

            }

        }

    }


    /*
       Compatibilidade com
       sistema antigo.
    */

    if (
        player.modo === modo &&
        player.posicao !== undefined &&
        player.posicao !== null
    ) {

        const numero =
            Number(
                player.posicao
            );


        if (
            Number.isInteger(
                numero
            )
        ) {

            return numero;

        }

    }


    return null;

}


/* =========================================
   CALCULAR POSIÇÕES DA MESMA TIER
========================================= */

function calcularPosicoesPorTier(
    lista,
    modo
) {

    const grupos = Object.create(null);


    /*
       Separar jogadores por tier.
    */

    lista.forEach(
        player => {

            const tier =
                normalizarTier(
                    player.tier
                );


            if (!tier)

                return;


            if (!grupos[tier]) {

                grupos[tier] = [];

            }


            grupos[tier].push(
                player
            );

        }
    );


    /*
       Processar cada tier.
    */

    Object.values(
        grupos
    ).forEach(
        grupo => {

            /*
               Se só existe um jogador,
               não existe posição manual.
            */

            if (
                grupo.length <= 1
            ) {

                grupo.forEach(
                    player => {

                        player.posicaoTier =
                            null;

                        player.bonusPosicao =
                            0;

                        player.temPosicaoEditavel =
                            false;

                    }
                );

                return;

            }


            /*
               Ordenação:

               1. posição salva
               2. nome
               3. ID
            */

            grupo.sort(
                (a, b) => {

                    const posA =
                        getPosicaoSalva(
                            a,
                            modo
                        );


                    const posB =
                        getPosicaoSalva(
                            b,
                            modo
                        );


                    const valorA =
                        posA === null
                            ? 999999
                            : posA;


                    const valorB =
                        posB === null
                            ? 999999
                            : posB;


                    if (
                        valorA !==
                        valorB
                    ) {

                        return (
                            valorA -
                            valorB
                        );

                    }


                    const nomeA =
                        (
                            a.nome ||
                            ""
                        ).toLowerCase();


                    const nomeB =
                        (
                            b.nome ||
                            ""
                        ).toLowerCase();


                    if (
                        nomeA !==
                        nomeB
                    ) {

                        return nomeA
                            .localeCompare(
                                nomeB
                            );

                    }


                    return (
                        a.id || ""
                    ).localeCompare(
                        b.id || ""
                    );

                }
            );


            /*
               Atribuir posição
               e bônus.
            */

            grupo.forEach(
                (player, index) => {

                    player.posicaoTier =
                        index + 1;


                    player.bonusPosicao =
                        BONUS_POSICAO_TIER[
                            index + 1
                        ] || 0;


                    /*
                       Só é editável se:

                       - usuário for Staff/Tester
                       - houver mais de um
                         jogador na tier
                    */

                    player.temPosicaoEditavel =
                        podeEditarPosicoes;

                }
            );

        }
    );

    }

 /* =========================================
   CALCULAR POSIÇÕES DO OVERALL
========================================= */

function calcularPosicoesOverall(lista) {

    const grupos = {};

    /*
       Separar jogadores pela mesma
       pontuação final.
    */

    lista.forEach(player => {

        const score = Number(player.score);

        if (!Number.isFinite(score))
            return;

        /*
           Usamos o score como chave.
        */

        const chave = score.toFixed(6);

        if (!grupos[chave]) {

            grupos[chave] = [];

        }

        grupos[chave].push(player);

    });


    /*
       Processar cada grupo de empate.
    */

    Object.values(grupos).forEach(grupo => {

        /*
           Se só existe um jogador
           com aquela pontuação,
           não existe posição editável.
        */

        if (grupo.length <= 1) {

            grupo.forEach(player => {

                player.posicaoOverall = null;

                player.temPosicaoOverallEditavel = false;

            });

            return;

        }


        /*
           Ordenação inicial:

           1. posição Overall salva
           2. quantidade de modos
           3. nome
           4. ID
        */

        grupo.sort((a, b) => {

            const posA =
                getPosicaoSalva(
                    a,
                    "overall"
                );

            const posB =
                getPosicaoSalva(
                    b,
                    "overall"
                );


            const valorA =
                posA === null
                    ? 999999
                    : posA;

            const valorB =
                posB === null
                    ? 999999
                    : posB;


            if (
                valorA !== valorB
            ) {

                return valorA - valorB;

            }


            /*
               Se ninguém tiver posição salva,
               mantém o desempate antigo:
               mais modos primeiro.
            */

            if (
                a.modos.size !==
                b.modos.size
            ) {

                return (
                    b.modos.size -
                    a.modos.size
                );

            }


            const nomeA =
                (a.nome || "").toLowerCase();

            const nomeB =
                (b.nome || "").toLowerCase();


            if (
                nomeA !== nomeB
            ) {

                return nomeA.localeCompare(
                    nomeB
                );

            }


            return (
                a.id || ""
            ).localeCompare(
                b.id || ""
            );

        });


        /*
           Atribuir posição dentro
           do empate.
        */

        grupo.forEach(
            (player, index) => {

                player.posicaoOverall =
                    index + 1;


                /*
                   Só aparece o lápis
                   se houver empate.
                */

                player.temPosicaoOverallEditavel =
                    podeEditarPosicoes;

            }
        );

    });

}


/* =========================================
   STATUS / TAG DISCORD
========================================= */

const CARGOS_HIERARQUIA = ["owner", "admin", "mod", "tester", "famous", "media", "helper", "vip"];
const NOMES_CARGOS = {
    __proto__: null,
    owner: "Dono", admin: "Adm", mod: "Moderador", moderador: "Moderador",
    tester: "Tester", famous: "Famoso", famoso: "Famoso", media: "Média",
    "média": "Média", helper: "Ajudante", ajudante: "Ajudante", vip: "VIP",
    member: "Member"
};

function normalizarNick(valor) {
    return String(valor || "").trim().toLocaleLowerCase("pt-BR");
}

function getPlayerCargos(player) {
    const antigos = player?.discordTag && player.discordTag !== "none" ? [player.discordTag] : [];
    const atuais = Array.isArray(player?.cargos) ? player.cargos : [];
    // O nome da conta do Discord só aparece para a equipe logada; o público vê apenas os cargos.
    const normalizados = [...new Set([...atuais, ...antigos].map(c => String(c).trim().toLowerCase()).filter(Boolean))]
        .filter(c => podeEditarPosicoes || Object.hasOwn(NOMES_CARGOS, c));
    return normalizados.sort((a, b) => {
        const ia = CARGOS_HIERARQUIA.indexOf(a);
        const ib = CARGOS_HIERARQUIA.indexOf(b);
        return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
}

function getCargoPrincipal(player) {
    return getPlayerCargos(player).find(c => CARGOS_HIERARQUIA.includes(c)) || getPlayerCargos(player)[0] || "";
}

function getStatus(player) {
    // Aceita os formatos usados por versões antigas do cadastro e pelo Firebase.
    const raw = String(player?.status ?? "").trim().toLocaleLowerCase("pt-BR");
    const ativo = player?.ativo;
    if (ativo === false) return "inactive";
    if (["inactive", "inativo", "inativa", "desativado", "desativada", "disabled", "false", "0"].includes(raw)) return "inactive";
    return "active";
}

// Aposentadoria é por modo. No Overall, só conta como aposentado quem saiu de todos os seus modos.
function bmcModosAposentados(nome) {
    const chave = normalizarNick(nome);
    const modos = new Map();
    playersRaw.forEach(p => {
        if (!p.tier || !MODOS.includes(p.modo) || normalizarNick(p.nome) !== chave) return;
        modos.set(p.modo, modos.get(p.modo) || getStatus(p) === "inactive");
    });
    return modos;
}

function bmcEstaAposentado(nome, modo) {
    const modos = bmcModosAposentados(nome);
    if (modo !== "overall") return modos.get(modo) === true;
    return modos.size > 0 && [...modos.values()].every(Boolean);
}

function formatDiscordTag(tag) {
    return NOMES_CARGOS[String(tag || "").toLowerCase()] || String(tag || "");
}

function getDiscordTagClass(tag) {
    return tag ? `tag-${String(tag).toLowerCase().replace(/[^a-z0-9_-]/g, "")}` : "";
}

function getDiscordTagHTML(player, todos = false) {
    const cargos = todos ? getPlayerCargos(player) : [getCargoPrincipal(player)].filter(Boolean);
    return cargos.map(tag => `<span class="leaderboard-discord-tag ${getDiscordTagClass(tag)}">${bmcEsc(formatDiscordTag(tag))}</span>`).join("");
}

function garantirEstilosTags() {
    if (document.getElementById("bmc-player-meta-styles")) return;

    const style = document.createElement("style");
    style.id = "bmc-player-meta-styles";
    style.textContent = `
        .leaderboard-player-meta {
            display:flex;
            align-items:center;
            gap:7px;
            flex-wrap:wrap;
            margin-top:6px;
        }
        .leaderboard-status,
        .leaderboard-discord-tag {
            display:inline-flex;
            align-items:center;
            gap:4px;
            padding:4px 8px;
            border-radius:999px;
            font-size:10px;
            font-weight:700;
            line-height:1;
        }
        .leaderboard-status.active {
            color:#22c55e;
            background:rgba(34,197,94,.12);
        }
        .leaderboard-status.inactive {
            color:#c99a78;
            background:rgba(201,154,120,.14);
        }
        .leaderboard-discord-tag {
            color:#d1d5db;
            background:rgba(255,255,255,.07);
        }
        .leaderboard-discord-tag.tag-admin { color:#ef4444; background:rgba(239,68,68,.12); }
        .leaderboard-discord-tag.tag-owner { color:#facc15; background:rgba(250,204,21,.12); }
        .leaderboard-discord-tag.tag-tester { color:#e91e63; background:rgba(233,30,99,.12); }
        .leaderboard-discord-tag.tag-media { color:#a855f7; background:rgba(168,85,247,.12); }
        .leaderboard-discord-tag.tag-famous { color:#ec4899; background:rgba(236,72,153,.12); }
        .leaderboard-discord-tag.tag-mod { color:#A855F7; background:rgba(168,85,247,.12); }
        .leaderboard-discord-tag.tag-helper { color:#22c55e; background:rgba(34,197,94,.12); }
        .leaderboard-discord-tag.tag-vip { color:#facc15; background:rgba(250,204,21,.12); }
        .leaderboard-discord-tag.tag-member { color:#9ca3af; background:rgba(156,163,175,.12); }
        .leaderboard-discord-tag.tag-helper { color:#22c55e; background:rgba(34,197,94,.12); }
        .leaderboard-discord-tag.tag-vip { color:#facc15; background:rgba(250,204,21,.12); }
    `;
    document.head.appendChild(style);
}


garantirEstilosTags();


/* =========================================
   CALCULAR RANKING
========================================= */

function calcularRanking(
    lista
) {

    /* =====================================
       RANKING DE MODO ESPECÍFICO
    ===================================== */

    if (
        filtroModo !== "overall"
    ) {

        const unicosModo = new Map();
        lista.filter(player => player.nome && player.modo && player.tier && MODOS.includes(player.modo))
            .forEach(player => {
                const chave = normalizarNick(player.nome);
                const existente = unicosModo.get(chave);
                if (!existente) unicosModo.set(chave, { ...player, cargos: getPlayerCargos(player) });
                else {
                    existente.cargos = [...new Set([...getPlayerCargos(existente), ...getPlayerCargos(player)])];
                    if (getStatus(player) === "inactive") existente.status = "inactive";
                    if (!existente.avatarUrl && player.avatarUrl) existente.avatarUrl = player.avatarUrl;
                }
            });

        const rankingModo =
            [...unicosModo.values()]
                .map(
                    player => ({

                        ...player,

                        posicoes: player.posicoes || {},

                        tier:
                            normalizarTier(
                                player.tier
                            ),

                        score:
                            getPoints(
                                player.tier
                            ),

                        modoTiers: {

                            [player.modo]:
                                normalizarTier(
                                    player.tier
                                )

                        },

                        tiers: [

                            normalizarTier(
                                player.tier
                            )

                        ],

                        modos:
                            new Set([
                                player.modo
                            ])

                    })
                );


        /*
           Calcular posições somente
           entre jogadores da mesma tier.
        */

        calcularPosicoesPorTier(
            rankingModo,
            filtroModo
        );


        /*
           Ordenação principal:

           1. Tier
           2. Posição dentro da tier

           A posição NÃO permite
           ultrapassar outra tier.
        */

        rankingModo.sort(
            (a, b) => {

                const tierA =
                    ORDEM_TIER[
                        normalizarTier(
                            a.tier
                        )
                    ] || 999;


                const tierB =
                    ORDEM_TIER[
                        normalizarTier(
                            b.tier
                        )
                    ] || 999;


                if (
                    tierA !==
                    tierB
                ) {

                    return (
                        tierA -
                        tierB
                    );

                }


                return (

                    (
                        a.posicaoTier ||
                        999999
                    )

                    -

                    (
                        b.posicaoTier ||
                        999999
                    )

                );

            }
        );


        /*
           Pontuação do modo:

           Pontos da tier
           +
           bônus de posição.

           SEM bônus de especialista
           e SEM multiplicador.
        */

        rankingModo.forEach(
            (player, index) => {

                player.score = getPoints(player.tier); // sem bônus de posição

                // Posição real no ranking do modo, atravessando todas as tiers.
                player.posicaoModo = index + 1;

            }
        );

        return rankingModo;

    }


    /* =====================================
       RANKING GLOBAL
    ===================================== */

    const mapa = Object.create(null);


    lista.forEach(
        p => {

            if (
                !p.nome || !p.modo || !p.tier || !MODOS.includes(p.modo)
            ) {

                return;

            }


            /*
               Criar player.
            */

            const chaveNick = normalizarNick(p.nome);
            if (!mapa[chaveNick]) {

                mapa[chaveNick] = {
    id:
        p.id,

    nome:
        p.nome,

    discordId:
        p.discordId ? String(p.discordId) : "",

    cargos: getPlayerCargos(p),

    dispositivo:
        p.dispositivo ||
        "mobile",

    avatarUrl:
        p.avatarUrl ||
        "",

    tiers: [],

    modos:
        new Set(),

    modoTiers: {},

    pontos: 0
};

            }


            const player =
                mapa[chaveNick];


            /*
               Avatar.
            */

            if (
                p.avatarUrl
            ) {

                player.avatarUrl =
                    p.avatarUrl;

            }

            player.cargos = [...new Set([...(player.cargos || []), ...getPlayerCargos(p)])];
            if (getStatus(p) === "inactive") player.status = "inactive";
            // Alguns registros antigos não têm discordId: usa o primeiro que aparecer.
            if (!player.discordId && p.discordId) player.discordId = String(p.discordId);

            if (
                (!player.discordTag || player.discordTag === "none") &&
                p.discordTag &&
                p.discordTag !== "none"
            ) {
                player.discordTag = p.discordTag;
            }


            /*
               Não duplicar o mesmo
               modo do mesmo jogador.
            */

            if (
                player.modoTiers[
                    p.modo
                ]
            ) {

                return;

            }


            const tier =
                normalizarTier(
                    p.tier
                );


            player.modoTiers[
                p.modo
            ] =
                tier;


            player.modos.add(
                p.modo
            );


            player.tiers.push(
                tier
            );


            player.pontos +=
                getPoints(
                    tier
                );

        }
    );


    const ranking = Object.values(mapa);

    // Posição real em cada modo: ordena por tier e desempate da tier,
    // depois numera a lista inteira (não reinicia em #1 a cada tier).
    const posicoesPorModo = Object.create(null);
    MODOS.forEach(modo => {
        const grupoModo = ranking
            .filter(player => player.modoTiers?.[modo])
            .map(player => ({
                id: player.id,
                nome: player.nome,
                tier: player.modoTiers[modo],
                posicoes: player.posicoes || {},
                posicao: player.posicao,
                modo
            }));
        if (!grupoModo.length) return;
        calcularPosicoesPorTier(grupoModo, modo);
        grupoModo.sort((a, b) => {
            const tierA = ORDEM_TIER[normalizarTier(a.tier)] ?? 999;
            const tierB = ORDEM_TIER[normalizarTier(b.tier)] ?? 999;
            if (tierA !== tierB) return tierA - tierB;
            return (a.posicaoTier || 999999) - (b.posicaoTier || 999999);
        });
        grupoModo.forEach((player, index) => {
            const nick = normalizarNick(player.nome);
            if (!posicoesPorModo[nick]) posicoesPorModo[nick] = {};
            posicoesPorModo[nick][modo] = index + 1;
        });
    });
    ranking.forEach(player => {
        player.modoPosicoes = posicoesPorModo[normalizarNick(player.nome)] || {};
        player.tierMedia = calcularTierMedia(player.modoTiers);
    });

    /*
       Calcular score global.

       IMPORTANTE:

       Pontos = sistema antigo.

       Bônus especialista = SIM.

       Multiplicador por quantidade
       de modos = SIM.

       Bônus de posição = NÃO.
    */

    ranking.forEach(
        player => {

            player.score = calcularPontuacaoGeral(player.pontos);

        }
    );


    /*
   ======================================
   POSIÇÕES DO OVERALL
   ======================================

   Jogadores com pontuação diferente
   continuam sendo ordenados normalmente.

   Jogadores com EXATAMENTE a mesma
   pontuação podem ter posição manual.
*/

calcularPosicoesOverall(
    ranking
);


/*
   ======================================
   ORDENAR OVERALL
   ======================================
*/

ranking.sort(
    (a, b) => {

        /*
           Primeiro:
           maior pontuação.
        */

        const diferenca =
            b.score -
            a.score;


        if (
            diferenca !== 0
        ) {

            return diferenca;

        }


        /*
           Se empatar em pontos:
           posição manual do Overall.
        */

        const posA =
            a.posicaoOverall === null ||
            a.posicaoOverall === undefined
                ? 999999
                : a.posicaoOverall;


        const posB =
            b.posicaoOverall === null ||
            b.posicaoOverall === undefined
                ? 999999
                : b.posicaoOverall;


        if (
            posA !== posB
        ) {

            return posA - posB;

        }


        /*
           Fallback:
           mais modos primeiro.
        */

        return (
            b.modos.size -
            a.modos.size
        );

    }
);


    return ranking;

}


/* =========================================
   FILTROS
========================================= */

function aplicarFiltros() {

    let filtrados =
        [...players];


    /*
       PESQUISA
    */

    if (
        filtroBusca
    ) {

        filtrados =
            filtrados.filter(
                player => {

                    const nome =
                        player.nome ||
                        "";


                    return normalizarNick(nome).includes(normalizarNick(filtroBusca));

                }
            );

    }




    if (filtroCargo !== "todos") {
        filtrados = filtrados.filter(player => getPlayerCargos(player).includes(filtroCargo));
    }

    // Status conforme a aba: no modo, o registro daquele modo; no Overall, todos os modos.
    // Em cópias: o registro original precisa manter o status de cada modo.
    filtrados = filtrados.map(player => {
        const aposentado = bmcEstaAposentado(player.nome, filtroModo);
        return { ...player, status: aposentado ? "inactive" : "active", ativo: aposentado ? false : undefined };
    });

    if (filtroStatus !== "todos") {
        filtrados = filtrados.filter(player => getStatus(player) === filtroStatus);
    }


    /*
       MODO
    */

    if (
        filtroModo !==
        "overall"
    ) {

        filtrados =
            filtrados.filter(
                player =>

                    player.modo ===
                    filtroModo

            );

    }


    const ranking =
        calcularRanking(
            filtrados
        );


    atualizarStats(
        ranking
    );


    renderTop3(
        ranking
    );


    renderRankingList(
        ranking
    );

}

/* =========================================
   TOP 3
========================================= */

function renderTop3(
    ranking
) {

    const container =
        document.getElementById(
            "top-three-container"
        );


    if (!container)

        return;


    container.innerHTML =
        "";


    if (
        ranking.length === 0
    ) {

        container.innerHTML =
            "<p>Nenhum player encontrado.</p>";

        return;

    }


    const top3 =
        ranking.slice(
            0,
            3
        );


    top3.forEach(
        (player, index) => {

            const medalha =

                index === 0
                    ? "🥇"

                    : index === 1
                    ? "🥈"

                    : "🥉";


            const avatar =
                getPlayerAvatar(
                    player,
                    120
                );


            container.innerHTML += `

                <div
                    class="top-card place-${index + 1}"
                >

                    <div class="top-medal">

                        ${medalha}

                    </div>


                    <img loading="lazy" decoding="async"
                        src="${bmcEsc(avatar)}"
                        class="top-avatar"
                        alt="${bmcEsc(player.nome)}"

                    >


                    <h2>

                        ${bmcEsc(player.nome)}

                    </h2>


                    <span>

                        ${Math.floor(
                            player.score
                        )}

                        pts

                    </span>

                </div>

            `;

        }
    );

    // Depois do laço: "innerHTML +=" recria os cartões e perderia listeners anteriores.
    container.querySelectorAll("img.top-avatar").forEach((img, i) => bmcAvatarFallback(img, top3[i].nome, 120));

}


/* =========================================
   RANKING COMPLETO
========================================= */

function renderRankingList(
    ranking
) {

    const container =
        document.getElementById(
            "leaderboard-list"
        );


    if (!container)

        return;


    container.innerHTML =
        "";


    ranking.forEach(
        (player, index) => {

            const position =
                index + 1;


            const avatar =
                getPlayerAvatar(
                    player,
                    100
                );


            const card =
                document.createElement(
                    "div"
                );


            card.className =
                `ranking-card rank-${position}`;


            card.style.cursor =
                "pointer";


            /*
               Abrir modal.
            */

            card.addEventListener(
                "click",
                () => {

                    abrirPlayerModal(
                        player
                    );

                }
            );


            /*
               =================================
               BOTÃO DE EDITAR POSIÇÃO
               =================================
            */

            let editarHTML = "";


            /*
               O lápis aparece SOMENTE:

               - modo específico
               - usuário Tester/Staff
               - mais de um jogador na mesma tier
            */

            if (
    podeEditarPosicoes &&
    (
        (
            filtroModo !== "overall" &&
            player.temPosicaoEditavel === true
        )
        ||
        (
            filtroModo === "overall" &&
            player.temPosicaoOverallEditavel === true
        )
    )
) {

    editarHTML = `
        <button
            type="button"
            class="position-edit-btn"
            title="${
                filtroModo === "overall"
                    ? "Editar posição no Overall"
                    : "Editar posição dentro da tier"
            }"
            aria-label="Editar posição de ${bmcEsc(player.nome)}"
        >
            <i class="ri-pencil-line"></i>
        </button>
    `;

            }

            /*
               =================================
               BÔNUS DE POSIÇÃO
               =================================
            */

            let bonusHTML = "";


            if (false) { // bônus de posição removido da pontuação

                bonusHTML = `

                    <span
                        class="tier-position-bonus"
                    >

                        +${player.bonusPosicao}

                    </span>

                `;

            }


            card.innerHTML = `

                <div class="ranking-position">

                    #${position}

                </div>


                <img loading="lazy" decoding="async"
                    src="${bmcEsc(avatar)}"
                    class="ranking-avatar"
                    alt="${bmcEsc(player.nome)}"

                >


                <div class="ranking-info">

                    <div class="ranking-name">

                        ${bmcEsc(player.nome)}

                    </div>


                    <div class="leaderboard-player-meta">
                        <span class="leaderboard-status ${getStatus(player)}">
                            ● ${getStatus(player) === "inactive" ? "Aposentado" : "Ativo"}
                        </span>
                        ${getDiscordTagHTML(player)}
                    </div>


                    <div class="ranking-modes">

                        ${
                            filtroModo === "overall"

                                ? `${player.modos.size} modos`

                                : `${bmcEsc(formatTier(
                                    player.tier
                                ))}`

                        }

                    </div>

                </div>


                <div
                    class="
                        ranking-tier
                        tier-${bmcEsc(normalizarTier(
                            filtroModo === "overall" ? player.tierMedia : player.tier
                        ))}
                    "
                    title="${filtroModo === "overall" ? "Tier média dos modos" : "Tier do modo"}"
                >

                    ${bmcEsc(formatTier(
                        filtroModo === "overall" ? player.tierMedia : player.tier
                    ))}

                </div>


                <div class="ranking-points">

                    ${Math.floor(
                        player.score
                    )}

                    pts

                    ${bonusHTML}

                </div>


                ${podeEditarTudo && bmcRankingPeriod !== "alltime"
                    ? `<button type="button" class="player-edit-btn" title="Editar jogador" aria-label="Editar jogador"><i class="ri-pencil-line"></i></button>`
                    : editarHTML}

            `;


            bmcAvatarFallback(card.querySelector("img.ranking-avatar"), player.nome, 100);

            /*
               =================================
               EVENTO DO LÁPIS
               =================================
            */

            const editButton =
                card.querySelector(
                    ".position-edit-btn"
                );


            card.querySelector(".player-edit-btn")?.addEventListener("click", event => {
                event.stopPropagation();
                const temDesempate = filtroModo === "overall" ? player.temPosicaoOverallEditavel : player.temPosicaoEditavel;
                abrirEditorJogador(db, player.nome, {
                    ajustarPosicao: temDesempate ? () => (filtroModo === "overall" ? editarPosicaoOverall : editarPosicao)(player.id) : null
                });
            });

            if (
                editButton
            ) {

                editButton.addEventListener(
                    "click",
                    event => {

                        /*
                           Impede abrir o modal.
                        */

                        event.stopPropagation();


                        if (
    filtroModo === "overall"
) {

    editarPosicaoOverall(
        player.id
    );

} else {

    editarPosicao(
        player.id
    );

                        }

                    }
                );

            }


            container.appendChild(
                card
            );

        }
    );

}

/* =========================================
   EDITAR POSIÇÃO NO OVERALL
========================================= */

async function editarPosicaoOverall(id) {

    /*
       Verificar permissão.
    */

    if (
        !podeEditarPosicoes
    ) {

        alert(
            "Você não tem permissão para editar posições."
        );

        return;

    }


    /*
       Encontrar player.
    */

    const player =
        players.find(
            p =>
                p.id === id
        );


    if (!player) {

        alert(
            "Player não encontrado."
        );

        return;

    }


   

    /*
       Criar o Overall completo
       novamente para descobrir
       a pontuação real de todos.
    */

    const mapa = Object.create(null);


    players.forEach(p => {

        if (
            !p.nome || !p.modo || !p.tier || !MODOS.includes(p.modo)
        ) {

            return;

        }


        const chaveNick = normalizarNick(p.nome);
        if (!mapa[chaveNick]) {

            mapa[chaveNick] = {

                id: p.id,

                nome: p.nome,

                dispositivo:
                    p.dispositivo ||
                    "mobile",

                avatarUrl:
                    p.avatarUrl ||
                    "",

                status:
                    p.status ||
                    "active",

                discordTag:
                    p.discordTag ||
                    "none",

                cargos: getPlayerCargos(p),

                tiers: [],

                modos:
                    new Set(),

                modoTiers: {},

                pontos: 0

            };

        }


        const jogador =
            mapa[chaveNick];


        if (
            jogador.modoTiers[p.modo]
        ) {

            return;

        }


        const tier =
            normalizarTier(
                p.tier
            );


        jogador.modoTiers[p.modo] =
            tier;


        jogador.modos.add(
            p.modo
        );


        jogador.tiers.push(
            tier
        );


        jogador.pontos +=
            getPoints(
                tier
            );

    });


    const ranking =
        Object.values(
            mapa
        );


    /*
       Calcular score global
       exatamente igual ao
       sistema principal.
    */

    ranking.forEach(
        jogador => {

            jogador.score = calcularPontuacaoGeral(jogador.pontos);

        }
    );


    /*
       Encontrar o jogador
       dentro desse Overall.
    */

    const jogadorAtual =
        ranking.find(
            jogador =>
                jogador.id === id
        );


    if (!jogadorAtual) {

        alert(
            "Não foi possível encontrar o jogador no Overall."
        );

        return;

    }


    /*
       Encontrar todos que possuem
       exatamente a mesma pontuação.
    */

    const mesmaPontuacao =
        ranking.filter(
            jogador =>
                Math.abs(
                    jogador.score -
                    jogadorAtual.score
                ) < 0.000001
        );


    /*
       Se não houver empate,
       não existe posição editável.
    */

    if (
        mesmaPontuacao.length <= 1
    ) {

        alert(
            "Esse player não está empatado em pontos com outro player. A posição não pode ser editada."
        );

        return;

    }


    /*
       Organizar o grupo do empate.
    */

    mesmaPontuacao.sort(
        (a, b) => {

            const posA =
                getPosicaoSalva(
                    a,
                    "overall"
                );


            const posB =
                getPosicaoSalva(
                    b,
                    "overall"
                );


            const valorA =
                posA === null
                    ? 999999
                    : posA;


            const valorB =
                posB === null
                    ? 999999
                    : posB;


            if (
                valorA !== valorB
            ) {

                return (
                    valorA -
                    valorB
                );

            }


            /*
               Se ainda não houver
               posição salva, usar
               quantidade de modos.
            */

            if (
                a.modos.size !==
                b.modos.size
            ) {

                return (
                    b.modos.size -
                    a.modos.size
                );

            }


            return (
                a.nome || ""
            ).localeCompare(
                b.nome || ""
            );

        }
    );


    /*
       Descobrir posição atual.
    */

    let posicaoAtual =
        getPosicaoSalva(
            jogadorAtual,
            "overall"
        );


    if (
        posicaoAtual === null
    ) {

        posicaoAtual =
            mesmaPontuacao.findIndex(
                jogador =>
                    jogador.id === id
            ) + 1;

    }


    /*
       Perguntar nova posição.
    */

    const novaPosicao =
        prompt(

            `Posição de ${player.nome} no Overall:

Pontos: ${Math.floor(
    jogadorAtual.score
)}

Existem ${mesmaPontuacao.length} players empatados.

Digite uma posição de 1 até ${mesmaPontuacao.length}.`,

            posicaoAtual

        );


    if (
        novaPosicao === null
    ) {

        return;

    }


    const numero =
        Number(
            novaPosicao
        );


    /*
       Validar.
    */

    if (
        !Number.isInteger(
            numero
        )
    ) {

        alert(
            "Digite um número inteiro."
        );

        return;

    }


    if (
        numero < 1 ||
        numero > mesmaPontuacao.length
    ) {

        alert(
            `A posição deve estar entre 1 e ${mesmaPontuacao.length}.`
        );

        return;

    }


    /*
       Descobrir posição atual
       dentro do grupo.
    */

    const jogadorIndex =
        mesmaPontuacao.findIndex(
            jogador =>
                jogador.id === id
        );


    if (
        jogadorIndex === -1
    ) {

        alert(
            "Não foi possível encontrar o jogador."
        );

        return;

    }


    /*
       Remover da posição atual.
    */

    const jogador =
        mesmaPontuacao.splice(
            jogadorIndex,
            1
        )[0];


    /*
       Colocar na nova posição.
    */

    mesmaPontuacao.splice(
        numero - 1,
        0,
        jogador
    );


    /*
       Salvar posição Overall
       de TODOS os empatados.

       Não mexe nas posições
       dos modos específicos.
    */

    try {

        const atualizacoes =
            mesmaPontuacao.map(
                async (
                    jogador,
                    index
                ) => {

                    const playerOriginal =
                        players.find(
                            p =>
                                p.id ===
                                jogador.id
                        );


                    const posicoesAtuais =
                        playerOriginal &&
                        playerOriginal.posicoes &&
                        typeof playerOriginal.posicoes === "object"

                            ? {
                                ...playerOriginal.posicoes
                            }

                            : {};


                    posicoesAtuais.overall =
                        index + 1;


                    await updateDoc(
                        doc(
                            db,
                            "players",
                            jogador.id
                        ),
                        {
                            posicoes:
                                posicoesAtuais
                        }
                    );

                }
            );


        await Promise.all(
            atualizacoes
        );


        alert(
            "Posições do Overall atualizadas com sucesso!"
        );


    } catch (error) {

        console.error(
            "Erro ao atualizar posição do Overall:",
            error
        );


        alert(
            "Erro ao atualizar posição do Overall. Verifique o console."
        );

    }

}


/*
   Disponibilizar globalmente.
*/

window.editarPosicaoOverall =
    editarPosicaoOverall;



/* =========================================
   EDITAR POSIÇÃO
========================================= */

async function editarPosicao(
    id
) {

    /*
       Verificar permissão.
    */

    if (
        !podeEditarPosicoes
    ) {

        alert(
            "Você não tem permissão para editar posições."
        );

        return;

    }


    /*
       Nunca permitir no Global.
    */

    if (
        filtroModo ===
        "overall"
    ) {

        alert(
            "As posições só podem ser editadas nos modos específicos."
        );

        return;

    }


    /*
       Encontrar player.
    */

    const player =
        players.find(
            p =>
                p.id === id
        );


    if (!player) {

        alert(
            "Player não encontrado."
        );

        return;

    }


    /*
       Encontrar todos os jogadores
       da mesma tier no mesmo modo.
    */

    const mesmaTier =
        players.filter(
            p =>

                p.modo ===
                player.modo

                &&

                normalizarTier(
                    p.tier
                ) ===
                normalizarTier(
                    player.tier
                )
        );


    /*
       Se houver somente um,
       não existe posição editável.
    */

    if (
        mesmaTier.length <= 1
    ) {

        alert(
            "Esse player é o único dessa tier neste modo. A posição não pode ser editada."
        );

        return;

    }


    /*
       Descobrir posição atual.
    */

    const posicaoAtualSalva =
        getPosicaoSalva(
            player,
            player.modo
        );


    /*
       Se ainda não houver posição,
       descobrir pela ordem atual.
    */

    let posicaoAtual =
        posicaoAtualSalva;


    if (
        posicaoAtual === null
    ) {

        const ordenadosInicial =
            [...mesmaTier].sort(
                (a, b) => {

                    const posA =
                        getPosicaoSalva(
                            a,
                            player.modo
                        );


                    const posB =
                        getPosicaoSalva(
                            b,
                            player.modo
                        );


                    const valorA =
                        posA === null
                            ? 999999
                            : posA;


                    const valorB =
                        posB === null
                            ? 999999
                            : posB;


                    if (
                        valorA !==
                        valorB
                    ) {

                        return (
                            valorA -
                            valorB
                        );

                    }


                    return (
                        a.nome || ""
                    ).localeCompare(
                        b.nome || ""
                    );

                }
            );


        posicaoAtual =
            ordenadosInicial
                .findIndex(
                    p =>
                        p.id === id
                ) + 1;

    }


    /*
       Perguntar nova posição.
    */

    const novaPosicao =
        prompt(

            `Posição de ${player.nome} dentro da tier ${formatTier(
                player.tier
            )} no modo ${player.modo}:

Digite uma posição de 1 até ${mesmaTier.length}.`,

            posicaoAtual

        );


    if (
        novaPosicao === null
    ) {

        return;

    }


    const numero =
        Number(
            novaPosicao
        );


    /*
       Validar número.
    */

    if (
        !Number.isInteger(
            numero
        )
    ) {

        alert(
            "Digite um número inteiro."
        );

        return;

    }


    if (
        numero < 1 ||
        numero > mesmaTier.length
    ) {

        alert(
            `A posição deve estar entre 1 e ${mesmaTier.length}.`
        );

        return;

    }


    /*
       Organizar jogadores
       pela posição atual.
    */

    try {

        const ordenados =
            [...mesmaTier].sort(
                (a, b) => {

                    const posA =
                        getPosicaoSalva(
                            a,
                            player.modo
                        );


                    const posB =
                        getPosicaoSalva(
                            b,
                            player.modo
                        );


                    const valorA =
                        posA === null
                            ? 999999
                            : posA;


                    const valorB =
                        posB === null
                            ? 999999
                            : posB;


                    if (
                        valorA !==
                        valorB
                    ) {

                        return (
                            valorA -
                            valorB
                        );

                    }


                    return (
                        a.nome || ""
                    ).localeCompare(
                        b.nome || ""
                    );

                }
            );


        /*
           Encontrar jogador.
        */

        const jogadorIndex =
            ordenados.findIndex(
                p =>
                    p.id === id
            );


        if (
            jogadorIndex === -1
        ) {

            alert(
                "Não foi possível encontrar o jogador."
            );

            return;

        }


        /*
           Remover jogador da posição atual.
        */

        const jogador =
            ordenados.splice(
                jogadorIndex,
                1
            )[0];


        /*
           Colocar na nova posição.
        */

        ordenados.splice(
            numero - 1,
            0,
            jogador
        );


        /*
           Atualizar todos da mesma tier.

           Usa o formato:

           posicoes: {
               BedFight: 1
           }

           Assim não apaga posições
           de outros modos.
        */

        const atualizacoes =
            ordenados.map(
                async (
                    p,
                    index
                ) => {

                    const posicoesAtuais =

                        p.posicoes &&
                        typeof p.posicoes === "object"

                            ? {
                                ...p.posicoes
                            }

                            : {};


                    posicoesAtuais[
                        player.modo
                    ] =
                        index + 1;


                    await updateDoc(

                        doc(
                            db,
                            "players",
                            p.id
                        ),

                        {
                            posicoes:
                                posicoesAtuais
                        }

                    );

                }
            );


        await Promise.all(
            atualizacoes
        );


        /*
           Atualizar também o
           sistema antigo "posicao"
           para compatibilidade.
        */

        const atualizacoesCompatibilidade =
            ordenados.map(
                async (
                    p,
                    index
                ) => {

                    await updateDoc(

                        doc(
                            db,
                            "players",
                            p.id
                        ),

                        {
                            posicao:
                                index + 1
                        }

                    );

                }
            );


        await Promise.all(
            atualizacoesCompatibilidade
        );


        alert(
            "Posições atualizadas com sucesso!"
        );


    } catch (error) {

        console.error(
            "Erro ao atualizar posição:",
            error
        );


        alert(
            "Erro ao atualizar posição. Verifique o console."
        );

    }

}


/*
   Disponibilizar função globalmente
   caso outro código precise chamar.
*/

window.editarPosicao =
    editarPosicao;


/* =========================================
   PESQUISA
========================================= */

const searchInput =
    document.querySelector(
        ".search-box input"
    );


if (
    searchInput
) {

    searchInput.addEventListener(
        "input",
        () => {

            filtroBusca =
                normalizarNick(searchInput.value);


            aplicarFiltros();

        }
    );

}




/* =========================================
   FILTRO DE MODO
========================================= */

const modeFilter =
    document.getElementById(
        "mode-filter"
    );


if (
    modeFilter
) {

    modeFilter.addEventListener(
        "change",
        () => {

            filtroModo =
                modeFilter.value;


            aplicarFiltros();

        }
    );

}


/* =========================================
   FILTROS DE CARGO E STATUS + DISPOSITIVO
========================================= */

function prepararFiltrosExtras() {
    const row = document.querySelector(".filters-row");
    if (!row) return;
    const cargos = [
        ["owner", "Dono"], ["admin", "Adm"], ["mod", "Moderador"], ["tester", "Tester"],
        ["famous", "Famoso"], ["media", "Média"], ["helper", "Ajudante"], ["vip", "VIP"]
    ];
    if (!document.getElementById("cargo-filter")) {
        const wrap = document.createElement("div"); wrap.className = "filter-item";
        const label = document.createElement("label"); label.htmlFor = "cargo-filter"; label.textContent = "Cargo";
        const select = document.createElement("select"); select.id = "cargo-filter";
        select.innerHTML = `<option value="todos">Todos os cargos</option>` + cargos.map(([v,n]) => `<option value="${v}">${n}</option>`).join("");
        select.addEventListener("change", () => { filtroCargo = select.value; aplicarFiltros(); });
        wrap.append(label, select); row.appendChild(wrap);
    }
    const statusSelect = document.getElementById("status-filter");
    if (statusSelect) {
        statusSelect.value = filtroStatus;
        statusSelect.addEventListener("change", () => {
            filtroStatus = statusSelect.value || "todos";
            aplicarFiltros();
        });
    }
}

prepararFiltrosExtras();

/* =========================================
   DISPOSITIVO (mobile, pc ou controller)
   Aceita os nomes em português e os valores antigos do banco.
========================================= */
function bmcDeviceKey(value) {
    const v = String(value || "").trim().toLowerCase();
    if (/(^|[^a-z])(pc|computador|desktop|windows)([^a-z]|$)/.test(v)) return "pc";
    if (/controle|controller|gamepad|console|joystick/.test(v)) return "controller";
    return "mobile";
}

/* =========================================
   ESTATÍSTICAS
========================================= */

// Cartões "Ativos" / "Inativos": contagem de jogadores únicos (independe dos filtros da tela).
function atualizarStatusStats() {

    const ativosEl = document.getElementById("active-count");
    const inativosEl = document.getElementById("inactive-count");

    const jogadores = new Map();

    playersRaw.forEach(p => {

        if (!p.nome || !p.modo || !p.tier || !MODOS.includes(p.modo)) return;

        const chave = normalizarNick(p.nome);
        const inativo = getStatus(p) === "inactive";

        // Só entra na contagem de aposentados quem saiu de todos os modos.
        jogadores.set(chave, jogadores.has(chave) ? jogadores.get(chave) && inativo : inativo);

    });

    let inativos = 0;
    jogadores.forEach(inativo => { if (inativo) inativos++; });

    if (ativosEl) ativosEl.textContent = jogadores.size - inativos;
    if (inativosEl) inativosEl.textContent = inativos;

    // Contadores por dispositivo: jogadores únicos que têm algum registro em PC ou Controle.
    const porDispositivo = { pc: new Set(), controller: new Set() };
    playersRaw.forEach(p => {
        if (!p.nome || !p.modo || !p.tier || !MODOS.includes(p.modo)) return;
        const dispositivo = bmcDeviceKey(p.dispositivo);
        if (porDispositivo[dispositivo]) porDispositivo[dispositivo].add(normalizarNick(p.nome));
    });
    const pcEl = document.getElementById("pc-count");
    const controleEl = document.getElementById("controller-count");
    if (pcEl) pcEl.textContent = porDispositivo.pc.size;
    if (controleEl) controleEl.textContent = porDispositivo.controller.size;

}

function atualizarStats(
    ranking
) {

    const totalPlayers =
        document.getElementById(
            "total-players"
        );


    /*
       TOTAL
    */

    const nomes =
        new Set(

            ranking.map(player => normalizarNick(player.nome)).filter(Boolean)

        );


    if (
        totalPlayers
    ) {

        totalPlayers.textContent =
            nomes.size;

    }


    atualizarStatusStats();

}


/* =========================================
   MODAL
========================================= */

function abrirPlayerModal(
    player
) {

    const modal =
        document.getElementById(
            "player-modal"
        );


    const body =
        document.getElementById(
            "player-modal-body"
        );


    if (
        !modal ||
        !body
    )

        return;


    /*
       Avatar
    */

    const avatar =
        getPlayerAvatar(
            player,
            150
        );


    /*
       Ícone
    */

    /*
       Tiers por modo
    */

    let modosHTML =
        "";


    if (

        player.modoTiers &&

        Object.keys(
            player.modoTiers
        ).length > 0

    ) {

        modosHTML =

            Object.entries(
                player.modoTiers
            )

            .map(
                ([modo, tier]) => {

                    return `

                        <div
                            class="player-mode-row"
                        >

                            <span class="mode-name">${bmcEsc(modo)}${bmcModosAposentados(player.nome).get(modo) ? ' <span class="leaderboard-status inactive">Aposentado</span>' : ""}</span>


                            <div class="player-mode-tier-group">
                                <span class="player-tier tier-${bmcEsc(normalizarTier(tier))}">${bmcEsc(formatTier(tier))}${player.modoPosicoes?.[modo] ? ` #${bmcEsc(player.modoPosicoes[modo])}` : (filtroModo === modo && player.posicaoTier ? ` #${bmcEsc(player.posicaoTier)}` : "")}</span>
                            </div>

                        </div>

                    `;

                }

            )

            .join("");

    }

    else {

        modosHTML = `

            <p class="no-modes">

                Nenhum modo encontrado.

            </p>

        `;

    }


    /*
       Posição dentro da tier
       somente em modo específico.
    */

    let posicaoHTML =
        "";


    if (
        filtroModo !==
        "overall" &&

        player.posicaoModo
    ) {

        posicaoHTML = `

            <div
                class="modal-tier-position"
            >

                <span>

                    Posição no modo ${bmcEsc(filtroModo)}

                </span>


                <strong>

                    #${bmcEsc(player.posicaoModo)}

                </strong>

            </div>

        `;

    }


    // O perfil sempre calcula a média usando todos os modos do jogador,
    // mesmo quando o modal é aberto a partir de um ranking de modo específico.
    const modoTiersPerfil = {};
    if (bmcRankingPeriod === "alltime" && typeof bmcAllTimePublicList === "function") {
        MODOS.forEach(modo => {
            const listaHistorica = bmcAllTimePublicList(BMC_ALL_TIME_MODE_IDS[modo]) || [];
            const registro = listaHistorica.find(item => normalizarNick(item.nick) === normalizarNick(player.nome));
            if (registro) modoTiersPerfil[modo] = registro.tier;
        });
    } else {
        players.forEach(registro => {
            if (normalizarNick(registro.nome) !== normalizarNick(player.nome)) return;
            if (!MODOS.includes(registro.modo) || !registro.tier) return;
            if (!modoTiersPerfil[registro.modo]) modoTiersPerfil[registro.modo] = normalizarTier(registro.tier);
        });
    }
    // Fallback para registros já agregados (por exemplo, listas históricas completas).
    if (!Object.keys(modoTiersPerfil).length) Object.assign(modoTiersPerfil, player.modoTiers || {});
    const tierMedia = calcularTierMedia(modoTiersPerfil);
    const totalModosComTier = Object.values(modoTiersPerfil)
        .filter(tier => getPoints(tier) > 0).length;
    // Testes e comps ficam no perfil do Discord. Procura pelo ID e, se o registro não tiver ID, pelo Nick.
    const perfil = (
        bmcProfiles.find(item => player.discordId && String(item.id) === String(player.discordId)) ||
        bmcProfiles.find(item => normalizarNick(item.data?.nick || item.data?.nickLower) === normalizarNick(player.nome))
    )?.data || {};
    const compsVencidas = Number(perfil.compsVencidas || 0);
    const compsPerdidas = Number(perfil.compsPerdidas || 0);
    const testesPassados = Number(perfil.testesPassados || 0);
    const testesReprovados = Number(perfil.testesReprovados || 0);
    const torneiosVencidos = bmcTournamentRecords.filter(item => {
        const t = item.data || {};
        return String(t.status || "").toLowerCase() === "completed" &&
            normalizarNick(t.championNick) === normalizarNick(player.nome);
    }).length;
    const posicaoGeralHTML = filtroModo === "overall" && player.posicaoOverall
        ? `<div class="modal-tier-position"><span>Posição no Overall</span><strong>#${bmcEsc(player.posicaoOverall)}</strong></div>`
        : "";

    /*
       Modal
    */

    body.innerHTML = `

        <div
            class="modal-player-header"
        >

            <img loading="lazy" decoding="async"

                src="${bmcEsc(avatar)}"

                class="modal-player-avatar"

                alt="${bmcEsc(player.nome)}"


            >


            <div
                class="modal-player-info"
            >

                <h2>

                    ${bmcEsc(player.nome)}

                </h2>


                <div class="leaderboard-player-meta">
                    <span class="leaderboard-status ${getStatus(player)}">
                        ● ${getStatus(player) === "inactive" ? "Aposentado" : "Ativo"}
                    </span>
                    ${getDiscordTagHTML(player, true)}
                </div>

            </div>

        </div>


        <div class="modal-player-score modal-player-average-tier">
            <span>Tier Overall</span>
            <strong class="ranking-tier tier-${bmcEsc(normalizarTier(tierMedia))}">${tierMedia ? bmcEsc(formatTier(tierMedia)) : "Sem tier"}</strong>
            <small>Média de ${totalModosComTier} ${totalModosComTier === 1 ? "modo" : "modos"} com tier</small>
        </div>


        ${posicaoHTML}
        ${posicaoGeralHTML}

        <section class="bmc-profile-stats">
            <h3>Histórico competitivo</h3>
            <div class="bmc-profile-stats-grid">
                <article class="bmc-profile-stat tournament-stat"><span class="bmc-profile-stat-icon">🏆</span><span class="bmc-profile-stat-label">Torneios vencidos</span><strong>${torneiosVencidos}</strong></article>
                <article class="bmc-profile-stat comp-stat"><span class="bmc-profile-stat-icon">⚔</span><span class="bmc-profile-stat-label">Comps W/L</span><strong>${compsVencidas}<small> / ${compsPerdidas}</small></strong></article>
                <article class="bmc-profile-stat test-fail-stat"><span class="bmc-profile-stat-icon">▤</span><span class="bmc-profile-stat-label">Tests P/R</span><strong>${testesPassados}<small> / ${testesReprovados}</small></strong></article>
            </div>
            <p class="bmc-profile-legend">W = Win · L = Lose · P = Passou · R = Reprovado</p>
        </section>

        <div
            class="modal-modes"
        >

            <h3>

                Tiers por modo

            </h3>


            <div
                class="player-modes-list"
            >

                ${modosHTML}

            </div>

        </div>

    `;


    bmcAvatarFallback(body.querySelector("img.modal-player-avatar"), player.nome, 150);

    modal.classList.add(
        "active"
    );


    document.body.classList.add(
        "modal-open"
    );

}


/* =========================================
   FECHAR MODAL
========================================= */

function fecharPlayerModal() {

    const modal =
        document.getElementById(
            "player-modal"
        );


    if (
        !modal
    )

        return;


    modal.classList.remove(
        "active",
    );


    document.body.classList.remove(
        "modal-open"
    );

}


window.fecharPlayerModal =
    fecharPlayerModal;

/* =========================================
   BOTÃO FECHAR MODAL
========================================= */

const closeModalButton =
    document.querySelector(
        ".modal-close"
    );


if (
    closeModalButton
) {

    closeModalButton.addEventListener(
        "click",
        fecharPlayerModal
    );

}


/* =========================================
   OVERLAY
========================================= */

const modalOverlay =
    document.querySelector(
        ".player-modal-overlay"
    );


if (
    modalOverlay
) {

    modalOverlay.addEventListener(
        "click",
        fecharPlayerModal
    );

}


/* =========================================
   ESC
========================================= */

document.addEventListener(
    "keydown",
    event => {

        if (
            event.key ===
            "Escape"
        ) {

            fecharPlayerModal();

        }

    }
);


/* =========================================
   DEBUG
========================================= */

console.log(
    "🔥 BMC Leaderboard V3 iniciado."
);

console.log(
    "👤 Usuário:",
    usuarioAtual
);

console.log(
    "✏️ Pode editar posições:",
    podeEditarPosicoes
);


/* =====================================================
   FILTROS DE PERÍODO (Atual / ALL TIME) E PERFIS
===================================================== */
const BMC_TIER_MODE_OPTIONS = ["BedFight", "Build UHC", "Mid Fight", "NodeBuff", "SkyWars", "Sumo", "Survival Games"];
let bmcProfiles = [];
let bmcTournamentRecords = [];
let bmcRankingType = "tiers";
let bmcRankingPeriod = "current";

const rankingPeriodFilter = document.getElementById("ranking-period-filter");
const rankingPeriodWrap = document.getElementById("ranking-period-wrap");
const seasonStatus = document.getElementById("alltime-status");
function bmcToDate(value) {
    if (!value) return null;
    if (typeof value.toDate === "function") return value.toDate();
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function bmcDevice(profile) {
    const value = String(profile.dispositivo || profile.device || "mobile").toLowerCase();
    if (["pc", "keyboard", "keyboard & mouse", "keyboard_mouse", "computer"].includes(value)) return "pc";
    if (["controller", "controle", "gamepad"].includes(value)) return "controller";
    return "mobile";
}

function bmcUpdateModeOptions() {
    const select = document.getElementById("mode-filter");
    if (!select) return;
    const selected = select.value;
    select.innerHTML = '<option value="overall">Overall</option>' + BMC_TIER_MODE_OPTIONS.map(mode => `<option value="${mode}">${mode}</option>`).join("");
    select.value = BMC_TIER_MODE_OPTIONS.includes(selected) || selected === "overall" ? selected : "overall";
    filtroModo = select.value;
}


/* =====================================================
   ALL TIME — ranking histórico da BMC
   Lê as listas publicadas pela staff no bot
   (coleção bmcAllTimeRankings). É independente do
   ranking atual.
   Pontuação: mesma fórmula nova (Math.ceil(soma / 7)).
   Máximo de 15 jogadores por lista.
===================================================== */
const BMC_ALL_TIME_MAX = 15;
const BMC_ALL_TIME_MODE_IDS = {
    "BedFight": "bedfight",
    "Build UHC": "buildUhc",
    "Mid Fight": "midFight",
    "NodeBuff": "nodebuff",
    "SkyWars": "skywars",
    "Sumo": "sumo",
    "Survival Games": "survivalGames"
};
let bmcAllTimeDocs = {};
let bmcAllTimeReady = false;

// Somente listas finalizadas (publicadas) aparecem. Rascunhos (draftPlayers) nunca são lidos.
function bmcAllTimePublicList(docId) {
    const data = bmcAllTimeDocs[docId];
    if (!data || data.finalized !== true || !Array.isArray(data.players)) return null;
    return data.players
        .map(p => ({ nick: String(p?.nick || "").trim(), tier: normalizarTier(p?.tier), position: Number(p?.position) }))
        .filter(p => p.nick && ORDEM_TIER[p.tier] !== undefined)
        .sort((a, b) =>
            (Number.isFinite(a.position) ? a.position : 999999) - (Number.isFinite(b.position) ? b.position : 999999) ||
            a.nick.localeCompare(b.nick, "pt-BR"));
}

function bmcBuildAllTimeRanking() {
    const busca = normalizarNick(filtroBusca);
    const combina = nick => !busca || normalizarNick(nick).includes(busca);
    const base = (nick, extra) => ({
        id: `alltime-${normalizarNick(nick)}`,
        nome: nick,
        cargos: [],
        dispositivo: "mobile",
        avatarUrl: "",
        status: "active",
        posicoes: {},
        modoPosicoes: {},
        ...extra
    });

    // Lista de um modo: posição definida manualmente pela staff.
    if (filtroModo !== "overall") {
        const lista = bmcAllTimePublicList(BMC_ALL_TIME_MODE_IDS[filtroModo]);
        if (!lista) return { ranking: [], published: false };
        const ranking = lista
            .filter(p => combina(p.nick))
            .slice(0, BMC_ALL_TIME_MAX)
            .map((p, i) => base(p.nick, {
                tier: p.tier,
                tiers: [p.tier],
                modos: new Set([filtroModo]),
                modoTiers: { [filtroModo]: p.tier },
                score: getPoints(p.tier),
                posicaoModo: i + 1
            }));
        return { ranking, published: true };
    }

    // Geral: soma dos pontos dos tiers históricos nos 7 modos / 7 (arredondado para cima).
    const mapa = new Map();
    let publicadas = 0;
    MODOS.forEach(modo => {
        const lista = bmcAllTimePublicList(BMC_ALL_TIME_MODE_IDS[modo]);
        if (!lista) return;
        publicadas++;
        lista.forEach(p => {
            const chave = normalizarNick(p.nick);
            if (!mapa.has(chave)) mapa.set(chave, { nome: p.nick, modoTiers: {}, pontos: 0 });
            const jogador = mapa.get(chave);
            if (jogador.modoTiers[modo]) return;
            jogador.modoTiers[modo] = p.tier;
            jogador.pontos += getPoints(p.tier);
        });
    });
    if (!publicadas) return { ranking: [], published: false };

    // Desempate: posição na lista Overall publicada pela staff (se existir).
    const overall = bmcAllTimePublicList("overall") || [];
    const posOverall = new Map(overall.map((p, i) => [normalizarNick(p.nick), Number.isFinite(p.position) ? p.position : i + 1]));

    const ranking = [...mapa.values()]
        .filter(j => combina(j.nome))
        .map(j => base(j.nome, {
            tiers: Object.values(j.modoTiers),
            modos: new Set(Object.keys(j.modoTiers)),
            modoTiers: j.modoTiers,
            tierMedia: calcularTierMedia(j.modoTiers),
            pontos: j.pontos,
            score: calcularPontuacaoGeral(j.pontos),
            posicaoOverall: posOverall.has(normalizarNick(j.nome)) ? posOverall.get(normalizarNick(j.nome)) : null
        }))
        .sort((a, b) =>
            b.score - a.score ||
            (a.posicaoOverall ?? 999999) - (b.posicaoOverall ?? 999999) ||
            b.modos.size - a.modos.size ||
            a.nome.localeCompare(b.nome, "pt-BR"))
        .slice(0, BMC_ALL_TIME_MAX);
    return { ranking, published: true };
}

function bmcToggleTierOnlyFilters(hidden) {
    ["status-filter", "cargo-filter"].forEach(id => {
        const wrap = document.getElementById(id)?.closest(".filter-item");
        if (wrap) wrap.style.display = hidden ? "none" : "";
    });
    // Nas listas ALL TIME (montadas pela staff) não existem dispositivo, status nem cargo.
    ["device-pill", "filters-toggle"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = hidden ? "none" : "";
    });
    const panel = document.getElementById("filters-panel");
    if (panel && hidden) panel.hidden = true;
}

function bmcRenderAllTime() {
    const { ranking, published } = bmcBuildAllTimeRanking();
    atualizarStats(ranking);
    renderTop3(ranking);
    renderRankingList(ranking);
    const list = document.getElementById("leaderboard-list");
    if (list && !ranking.length) {
        list.innerHTML = `<p class="no-players">${published ? "Nenhum jogador encontrado." : "A lista ALL TIME deste modo ainda não foi publicada."}</p>`;
    }
    if (seasonStatus) {
        seasonStatus.hidden = false;
        seasonStatus.innerHTML = `<strong>ALL TIME</strong><span>Ranking histórico da BMC • até ${BMC_ALL_TIME_MAX} jogadores</span>`;
    }
}

const bmcOriginalAplicarFiltros = aplicarFiltros;
aplicarFiltros = function() {
    if (rankingPeriodFilter && rankingPeriodFilter.value === "alltime") {
        bmcRankingPeriod = "alltime";
        bmcToggleTierOnlyFilters(true);
        const title = document.querySelector(".top-three .section-title");
        if (title) title.textContent = "Top 3 ALL TIME";
        const listTitle = document.querySelector(".players-list .section-title");
        if (listTitle) listTitle.textContent = "Ranking ALL TIME";
        if (!bmcAllTimeReady) {
            const list = document.getElementById("leaderboard-list");
            if (list) list.innerHTML = '<p class="no-players"><span class="bmc-loading" role="status">Carregando ranking ALL TIME<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></span></p>';
            return;
        }
        bmcRenderAllTime();
        return;
    }
    bmcToggleTierOnlyFilters(false);
    bmcRankingPeriod = "current";
    if (rankingPeriodWrap) rankingPeriodWrap.hidden = false;
    if (seasonStatus) seasonStatus.hidden = true;
    const title = document.querySelector(".top-three .section-title");
    if (title) title.textContent = "Top 3 Players";
    const listTitle = document.querySelector(".players-list .section-title");
    if (listTitle) listTitle.textContent = "Ranking";
    return bmcOriginalAplicarFiltros();
};

if (rankingPeriodFilter) {
    rankingPeriodFilter.value = "current";
    rankingPeriodFilter.addEventListener("change", () => {
        bmcRankingPeriod = rankingPeriodFilter.value === "alltime" ? "alltime" : "current";
        aplicarFiltros();
    });
}
// Perfis do Discord: testes passados/reprovados e comps vencidas/perdidas aparecem no perfil do jogador.
onSnapshot(collection(db, "profiles"), snapshot => {
    bmcProfiles = snapshot.docs.map(item => ({ id: item.id, data: item.data() || {} }));
}, error => console.error("Erro ao carregar perfis:", error));

// Histórico de torneios: a coleção e os campos seguem o bot BMC V2.
onSnapshot(collection(db, "bmcSiteProfiles"), snapshot => {
    bmcSkins = Object.fromEntries(snapshot.docs.map(item => [item.id, item.data().skinHead]));
    if (Object.keys(bmcSkins).length) aplicarFiltros();
}, error => console.warn("Skins indisponíveis:", error));

onSnapshot(collection(db, "bmcTournaments"), snapshot => {
    bmcTournamentRecords = snapshot.docs.map(item => ({ id: item.id, data: item.data() || {} }));
    if (document.getElementById("player-modal")?.classList.contains("active")) {
        // O próximo clique no jogador sempre abrirá o perfil com os dados atualizados.
    }
}, error => console.error("Erro ao carregar histórico de torneios:", error));


/* Estilos auxiliares (aviso do ALL TIME) */
const bmcNoticeStyle = document.createElement("style");
bmcNoticeStyle.textContent = `
.alltime-status{margin:16px auto 0;padding:12px 16px;border:1px solid rgba(54,207,10,.25);border-radius:12px;background:rgba(54,207,10,.06);display:flex;gap:14px;flex-wrap:wrap;align-items:center;color:var(--text-color,#e5e7eb);font-size:13px}
.alltime-status[hidden]{display:none!important}
.alltime-status strong{color:#36cf0a}
`;
document.head.appendChild(bmcNoticeStyle);


document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        const modal = document.getElementById("player-modal");
        if (modal?.classList.contains("active")) {
            modal.classList.remove("active");
            document.body.classList.remove("modal-open");
        }
    }
});


// Estado inicial explícito: abrir sempre em Tiers, período Atual e jogadores Ativos.
if (rankingPeriodFilter) rankingPeriodFilter.value = "current";
if (rankingPeriodWrap) rankingPeriodWrap.hidden = false;
const statusFilterInicial = document.getElementById("status-filter");
if (statusFilterInicial) statusFilterInicial.value = "todos";
filtroStatus = "todos";


/* =========================================
   CONTROLES DO RANKING
   Abas de modo, Atual / All Time, Dispositivo e o painel "Filtros".
   Os campos escondidos (#mode-filter e #ranking-period-filter) continuam sendo a fonte da verdade do restante do código.
========================================= */

(function bmcSetupControls() {

    const modeSelect = document.getElementById("mode-filter");
    const tabsWrap = document.getElementById("mode-tabs");
    const periodSelect = document.getElementById("ranking-period-filter");
    const periodWrap = document.getElementById("ranking-period-wrap");
    const deviceSelect = document.getElementById("device-filter");
    const toggle = document.getElementById("filters-toggle");
    const panel = document.getElementById("filters-panel");
    const clear = document.getElementById("filters-clear");
    const count = toggle ? toggle.querySelector(".filters-count") : null;

    // ----- abas de modo -----
    function syncTabs() {
        if (!tabsWrap || !modeSelect) return;
        tabsWrap.querySelectorAll("[data-mode-tab]").forEach(tab => {
            const on = tab.dataset.modeTab === modeSelect.value;
            tab.classList.toggle("active", on);
            tab.setAttribute("aria-selected", on ? "true" : "false");
        });
    }

    if (tabsWrap && modeSelect) {
        tabsWrap.addEventListener("click", event => {
            const tab = event.target.closest("[data-mode-tab]");
            if (!tab) return;
            modeSelect.value = tab.dataset.modeTab;
            modeSelect.dispatchEvent(new Event("change"));
            syncTabs();
            tab.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
        });
        syncTabs();
    }

    // ----- Atual / All Time -----
    if (periodWrap && periodSelect) {
        periodWrap.addEventListener("click", event => {
            const button = event.target.closest("[data-period]");
            if (!button) return;
            periodSelect.value = button.dataset.period;
            periodSelect.dispatchEvent(new Event("change"));
            periodWrap.querySelectorAll(".seg-btn").forEach(item => item.classList.toggle("active", item === button));
        });
    }

    // ----- dispositivo -----
    if (deviceSelect) {
        deviceSelect.addEventListener("change", () => {
            filtroDispositivo = deviceSelect.value;
            players = bmcFilterByDevice(playersRaw);
            aplicarFiltros();
        });
    }

    // ----- painel de filtros -----
    function updateFiltersState() {
        const status = document.getElementById("status-filter");
        const cargo = document.getElementById("cargo-filter");
        let active = 0;
        if (status && status.value !== "todos") active++;
        if (cargo && cargo.value !== "todos") active++;
        if (count) { count.textContent = active; count.hidden = active === 0; }
        if (toggle) toggle.classList.toggle("has-filters", active > 0);
    }

    if (toggle && panel) {
        toggle.addEventListener("click", () => {
            panel.hidden = !panel.hidden;
            toggle.setAttribute("aria-expanded", panel.hidden ? "false" : "true");
            toggle.classList.toggle("open", !panel.hidden);
        });
        panel.addEventListener("change", updateFiltersState);
    }

    if (clear) {
        clear.addEventListener("click", () => {
            const status = document.getElementById("status-filter");
            const cargo = document.getElementById("cargo-filter");
            if (status) { status.value = "todos"; status.dispatchEvent(new Event("change")); }
            if (cargo) { cargo.value = "todos"; cargo.dispatchEvent(new Event("change")); }
            updateFiltersState();
        });
    }

    updateFiltersState();

})();
