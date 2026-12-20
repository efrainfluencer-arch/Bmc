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

let filtroBusca = "";

let filtroCargo = "todos";
let filtroStatus = "active"; // padrão: somente jogadores ativos

let filtroModo = "overall";

let usuarioAtual = null;

let podeEditarPosicoes = false;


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

onSnapshot(

    collection(db, "players"),

    snapshot => {

        players =
            snapshot.docs.map(
                docSnapshot => ({

                    id:
                        docSnapshot.id,

                    ...docSnapshot.data()

                })
            );


        aplicarFiltros();

    },

    error => {

        console.error(
            "Erro ao carregar players:",
            error
        );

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
   AVATAR
========================================= */

function getPlayerAvatar(
    player,
    size = 100
) {

    if (
        player.avatarUrl
    ) {

        return player.avatarUrl;

    }


    return `https://tabavatars.net/avatar/?username=${encodeURIComponent(
        player.nome || ""
    )}&platform=bedrock&size=${size}&type=helm`;

}


/* =========================================
   NOMES DAS TIERS
   Internamente o banco guarda a chave (splus, aminus...). Na tela aparece o nome novo: HT (high), MT (mid) e LT (low), de 5 a 1.
   Também aceita os nomes antigos (S+, A-...) e os novos (HT1, LT5...) para não quebrar dados antigos.
========================================= */
const BMC_TIER_NAMES = {
    splus: "HT1", s: "MT1", sminus: "LT1",
    aplus: "HT2", a: "MT2", aminus: "LT2",
    bplus: "HT3", b: "MT3", bminus: "LT3",
    cplus: "HT4", c: "MT4", cminus: "LT4",
    dplus: "HT5", d: "MT5", dminus: "LT5"
};
const BMC_TIER_ALIASES = (() => {
    const aliases = {};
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
           Boxing: 2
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

    const grupos = {};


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
    const normalizados = [...new Set([...atuais, ...antigos].map(c => String(c).trim().toLowerCase()).filter(Boolean))];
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

function formatDiscordTag(tag) {
    return NOMES_CARGOS[String(tag || "").toLowerCase()] || String(tag || "");
}

function getDiscordTagClass(tag) {
    return tag ? `tag-${String(tag).toLowerCase().replace(/[^a-z0-9_-]/g, "")}` : "";
}

function getDiscordTagHTML(player, todos = false) {
    const cargos = todos ? getPlayerCargos(player) : [getCargoPrincipal(player)].filter(Boolean);
    return cargos.map(tag => `<span class="leaderboard-discord-tag ${getDiscordTagClass(tag)}">${formatDiscordTag(tag)}</span>`).join("");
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
            color:#9ca3af;
            background:rgba(156,163,175,.12);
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
        .ranking-card.player-inactive { opacity:.62; }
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

    const mapa = {};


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
    const posicoesPorModo = {};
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

    if (filtroStatus !== "todos") {
        // O status é do jogador: se qualquer registro dele estiver inativo, ele é inativo.
        const nicksInativos = new Set(players.filter(p => getStatus(p) === "inactive").map(p => normalizarNick(p.nome)));
        filtrados = filtrados.filter(player => (nicksInativos.has(normalizarNick(player.nome)) ? "inactive" : "active") === filtroStatus);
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
                    class="top-card place-${index + 1}${getStatus(player) === "inactive" ? " player-inactive" : ""}"
                >

                    <div class="top-medal">

                        ${medalha}

                    </div>


                    <img
                        src="${avatar}"
                        class="top-avatar"
                        alt="${player.nome}"

                        onerror="
                            this.onerror=null;
                            this.src='https://minotar.net/avatar/${encodeURIComponent(
                                player.nome
                            )}/120';
                        "
                    >


                    <h2>

                        ${player.nome}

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
                `ranking-card rank-${position}` +
                (getStatus(player) === "inactive"
                    ? " player-inactive"
                    : "");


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
            aria-label="Editar posição de ${player.nome}"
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


                <img
                    src="${avatar}"
                    class="ranking-avatar"
                    alt="${player.nome}"

                    onerror="
                        this.onerror=null;
                        this.src='https://minotar.net/avatar/${encodeURIComponent(
                            player.nome
                        )}/100';
                    "
                >


                <div class="ranking-info">

                    <div class="ranking-name">

                        ${player.nome}

                    </div>


                    <div class="leaderboard-player-meta">
                        <span class="leaderboard-status ${getStatus(player)}">
                            ● ${getStatus(player) === "inactive" ? "Inativo" : "Ativo"}
                        </span>
                        ${getDiscordTagHTML(player)}
                    </div>


                    <div class="ranking-modes">

                        ${
                            filtroModo === "overall"

                                ? `${player.modos.size} modos`

                                : `${formatTier(
                                    player.tier
                                )}`

                        }

                    </div>

                </div>


                <div
                    class="
                        ranking-tier
                        tier-${normalizarTier(
                            filtroModo === "overall" ? player.tierMedia : player.tier
                        )}
                    "
                    title="${filtroModo === "overall" ? "Tier média dos modos" : "Tier do modo"}"
                >

                    ${formatTier(
                        filtroModo === "overall" ? player.tierMedia : player.tier
                    )}

                </div>


                <div class="ranking-points">

                    ${Math.floor(
                        player.score
                    )}

                    pts

                    ${bonusHTML}

                </div>


                ${editarHTML}

            `;


            /*
               =================================
               EVENTO DO LÁPIS
               =================================
            */

            const editButton =
                card.querySelector(
                    ".position-edit-btn"
                );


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

    const mapa = {};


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
            filtroStatus = statusSelect.value || "active";
            aplicarFiltros();
        });
    }
}

prepararFiltrosExtras();

/* =========================================
   ESTATÍSTICAS
========================================= */

// Cartões "Ativos" / "Inativos": contagem de jogadores únicos (independe dos filtros da tela).
function atualizarStatusStats() {

    const ativosEl = document.getElementById("active-count");
    const inativosEl = document.getElementById("inactive-count");

    const jogadores = new Map();

    players.forEach(p => {

        if (!p.nome || !p.modo || !p.tier || !MODOS.includes(p.modo)) return;

        const chave = normalizarNick(p.nome);
        const inativo = getStatus(p) === "inactive";

        jogadores.set(chave, (jogadores.get(chave) || false) || inativo);

    });

    let inativos = 0;
    jogadores.forEach(inativo => { if (inativo) inativos++; });

    if (ativosEl) ativosEl.textContent = jogadores.size - inativos;
    if (inativosEl) inativosEl.textContent = inativos;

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

                            <span class="mode-name">${modo}</span>


                            <div class="player-mode-tier-group">
                                <span class="player-tier tier-${normalizarTier(tier)}">${formatTier(tier)}${player.modoPosicoes?.[modo] ? ` #${player.modoPosicoes[modo]}` : (filtroModo === modo && player.posicaoTier ? ` #${player.posicaoTier}` : "")}</span>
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

                    Posição no modo ${filtroModo}

                </span>


                <strong>

                    #${player.posicaoModo}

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
    const perfil = bmcRankedProfiles.find(item => String(item.id) === String(player.discordId || ""))?.data || {};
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
        ? `<div class="modal-tier-position"><span>Posição no Overall</span><strong>#${player.posicaoOverall}</strong></div>`
        : "";

    /*
       Modal
    */

    body.innerHTML = `

        <div
            class="modal-player-header"
        >

            <img

                src="${avatar}"

                class="modal-player-avatar"

                alt="${player.nome}"

                onerror="
                    this.onerror=null;
                    this.src='https://minotar.net/avatar/${encodeURIComponent(
                        player.nome
                    )}/150';
                "

            >


            <div
                class="modal-player-info"
            >

                <h2>

                    ${player.nome}

                </h2>


                <div class="leaderboard-player-meta">
                    <span class="leaderboard-status ${getStatus(player)}">
                        ● ${getStatus(player) === "inactive" ? "Inativo" : "Ativo"}
                    </span>
                    ${getDiscordTagHTML(player, true)}
                </div>

            </div>

        </div>


        <div class="modal-player-score modal-player-average-tier">
            <span>Tier Overall</span>
            <strong class="ranking-tier tier-${normalizarTier(tierMedia)}">${tierMedia ? formatTier(tierMedia) : "Sem tier"}</strong>
            <small>Média de ${totalModosComTier} ${totalModosComTier === 1 ? "modo" : "modos"} com tier</small>
        </div>


        ${posicaoHTML}
        ${posicaoGeralHTML}

        <section class="bmc-profile-stats">
            <h3>Histórico competitivo</h3>
            <div class="bmc-profile-stats-grid">
                <article class="bmc-profile-stat tournament-stat"><span class="bmc-profile-stat-icon">🏆</span><span class="bmc-profile-stat-label">Torneios vencidos</span><strong>${torneiosVencidos}</strong></article>
                <article class="bmc-profile-stat comp-stat"><span class="bmc-profile-stat-icon">⚔</span><span class="bmc-profile-stat-label">Comps W/L</span><strong>${compsVencidas}<small> / ${compsPerdidas}</small></strong></article>
                <article class="bmc-profile-stat test-stat"><span class="bmc-profile-stat-icon">✓</span><span class="bmc-profile-stat-label">Tests passados</span><strong>${testesPassados}</strong></article>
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
        "modal-ranked-open"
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
   BMC RANKED — TEMPORADAS (integrado sem alterar o score de tiers)
===================================================== */
const BMC_RANKED_MODES = {
    skywars: "SkyWars",
    bedfight: "BedFight",
    builduhc: "Build UHC",
    nodebuff: "NodeBuff"
};
const BMC_TIER_MODE_OPTIONS = ["BedFight", "Build UHC", "Mid Fight", "NodeBuff", "SkyWars", "Sumo", "Survival Games"];
const BMC_DIVISIONS = [
    { name: "Bronze IV", min: 0 }, { name: "Bronze III", min: 800 },
    { name: "Bronze II", min: 900 }, { name: "Bronze I", min: 1000 },
    { name: "Prata IV", min: 1100 }, { name: "Prata III", min: 1200 },
    { name: "Prata II", min: 1300 }, { name: "Prata I", min: 1400 },
    { name: "Ouro IV", min: 1500 }, { name: "Ouro III", min: 1600 },
    { name: "Ouro II", min: 1700 }, { name: "Ouro I", min: 1800 },
    { name: "Platina IV", min: 1900 }, { name: "Platina III", min: 2000 },
    { name: "Platina II", min: 2100 }, { name: "Platina I", min: 2200 },
    { name: "Diamante IV", min: 2300 }, { name: "Diamante III", min: 2400 },
    { name: "Diamante II", min: 2500 }, { name: "Diamante I", min: 2600 },
    { name: "Elite", min: 2700 }
];
let bmcRankedProfiles = [];
let bmcClanRecords = [];
let bmcClanRecordsReady = false;
let bmcEloScope = "players";
let bmcTournamentRecords = [];
let bmcRankedSeasons = [];
let bmcSelectedSeasonDoc = "current";
let bmcCurrentSeason = null;
let bmcSeasonDataReady = false;
let bmcRankedProfilesReady = false;
let bmcRankingType = "tiers";
let bmcRankingPeriod = "current";

const rankingTypeFilter = document.getElementById("ranking-type-filter");
const rankingPeriodFilter = document.getElementById("ranking-period-filter");
const rankingPeriodWrap = document.getElementById("ranking-period-wrap");
const seasonFilter = document.getElementById("season-filter");
const seasonFilterWrap = document.getElementById("season-filter-wrap");
const seasonStatus = document.getElementById("ranked-season-status");
const eloScopeFilter = document.getElementById("elo-scope-filter");
const eloScopeWrap = document.getElementById("elo-scope-wrap");

function bmcToDate(value) {
    if (!value) return null;
    if (typeof value.toDate === "function") return value.toDate();
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function bmcDivision(elo) {
    const value = Number(elo) || 0;
    return [...BMC_DIVISIONS].reverse().find(item => value >= item.min)?.name || "Bronze IV";
}

function bmcDevice(profile) {
    const value = String(profile.dispositivo || profile.device || "mobile").toLowerCase();
    if (["pc", "keyboard", "keyboard & mouse", "keyboard_mouse", "computer"].includes(value)) return "pc";
    if (["controller", "controle", "gamepad"].includes(value)) return "controller";
    return "mobile";
}

function bmcSeasonLabel(season) {
    return season?.name || `Temporada ${season?.number || "?"}`;
}

function bmcRefreshSeasonStatus() {
    if (!seasonStatus) return;
    const season = bmcSelectedSeasonDoc === "current"
        ? bmcCurrentSeason
        : bmcRankedSeasons.find(item => item.docId === bmcSelectedSeasonDoc)?.data;
    if (!season) {
        seasonStatus.hidden = true;
        return;
    }
    seasonStatus.hidden = false;
    const start = bmcToDate(season.startedAt);
    const end = bmcToDate(season.endsAt);
    const completed = season.status === "completed";
    let timing = completed ? "Temporada encerrada" : "Temporada ativa";
    if (!completed && end) {
        const remaining = Math.max(0, end.getTime() - Date.now());
        const days = Math.floor(remaining / 86400000);
        const hours = Math.floor((remaining % 86400000) / 3600000);
        timing = remaining <= 0 ? "Encerramento pendente de processamento" : `Termina em ${days}d ${hours}h`;
    }
    seasonStatus.innerHTML = `<strong>${bmcSeasonLabel(season)}</strong><span>${timing}</span>${start ? `<span>Início: ${start.toLocaleDateString("pt-BR")}</span>` : ""}${end ? `<span>Fim: ${end.toLocaleDateString("pt-BR")}</span>` : ""}`;
}

function bmcPopulateSeasonFilter() {
    if (!seasonFilter) return;
    const previous = bmcSelectedSeasonDoc;
    const seasons = [...bmcRankedSeasons].sort((a, b) => {
        const na = Number(a.data?.number) || 0;
        const nb = Number(b.data?.number) || 0;
        return nb - na;
    });
    seasonFilter.innerHTML = "";
    const currentOption = document.createElement("option");
    currentOption.value = "current";
    currentOption.textContent = bmcSeasonLabel(bmcCurrentSeason || { number: 1 });
    seasonFilter.appendChild(currentOption);
    seasons.forEach(item => {
        if (item.docId === "current") return;
        const option = document.createElement("option");
        option.value = item.docId;
        option.textContent = `${bmcSeasonLabel(item.data)}${item.data?.status === "completed" ? " (encerrada)" : ""}`;
        seasonFilter.appendChild(option);
    });
    const valid = [...seasonFilter.options].some(option => option.value === previous);
    bmcSelectedSeasonDoc = valid ? previous : "current";
    seasonFilter.value = bmcSelectedSeasonDoc;
}

function bmcBuildEloRanking() {
    const season = bmcSelectedSeasonDoc === "current"
        ? bmcCurrentSeason
        : bmcRankedSeasons.find(item => item.docId === bmcSelectedSeasonDoc)?.data;
    if (!season) return [];
    const modeSelect = document.getElementById("mode-filter");
    const selectedMode = modeSelect?.value || "overall";
    const result = [];

    bmcRankedProfiles.forEach(profileDoc => {
        const profile = profileDoc.data || {};
        const nick = String(profile.nick || profile.minecraftNick || "").trim();
        if (!nick) return;
        const device = bmcDevice(profile);
        if (filtroBusca && !nick.toLowerCase().includes(filtroBusca.toLowerCase())) return;

        const relevantModes = selectedMode === "overall" ? Object.keys(BMC_RANKED_MODES) : [selectedMode];
        const values = [];
        const modeScores = {};
        relevantModes.forEach(mode => {
            if (!BMC_RANKED_MODES[mode]) return;
            const modeValues = [];
            [1, 2, 3].forEach(format => {
                const value = profile[`rankedElo_${season.id}_${mode}_${format}`];
                if (value !== undefined && value !== null && Number.isFinite(Number(value))) {
                    modeValues.push(Number(value));
                    values.push(Number(value));
                }
            });
            if (modeValues.length) modeScores[mode] = Math.round(modeValues.reduce((a, b) => a + b, 0) / modeValues.length);
        });
        if (!values.length) return;
        const elo = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
        result.push({
            id: profileDoc.id,
            discordId: profileDoc.id,
            nome: nick,
            dispositivo: device,
            elo,
            score: elo,
            division: bmcDivision(elo),
            modeScores,
            modos: new Set(Object.keys(modeScores)),
            modoTiers: {},
            status: "active",
            rankedProfile: profile,
            rankedSeason: season
        });
    });
    return result.sort((a, b) => b.elo - a.elo || a.nome.localeCompare(b.nome, "pt-BR"));
}


function bmcBuildClanEloRanking() {
    const season = bmcSelectedSeasonDoc === "current"
        ? bmcCurrentSeason
        : bmcRankedSeasons.find(item => item.docId === bmcSelectedSeasonDoc)?.data;
    if (!season) return [];
    const selectedMode = document.getElementById("mode-filter")?.value || "overall";
    const rows = [];
    bmcClanRecords.forEach(record => {
        const clan = record.data || {};
        if (clan.status === "deleted" || clan.status === "inactive") return;
        const name = String(clan.name || clan.tag || "").trim();
        if (!name || (filtroBusca && !name.toLowerCase().includes(filtroBusca.toLowerCase()))) return;
        const modes = selectedMode === "overall" ? Object.keys(BMC_RANKED_MODES) : [selectedMode];
        const values = [], modeScores = {};
        modes.forEach(mode => {
            if (!BMC_RANKED_MODES[mode]) return;
            const modeValues = [1,2,3].map(format => clan[`clanElo_${season.id}_${mode}_${format}`])
                .filter(value => value !== undefined && value !== null && Number.isFinite(Number(value)))
                .map(Number);
            if (modeValues.length) {
                modeScores[mode] = Math.round(modeValues.reduce((a,b)=>a+b,0)/modeValues.length);
                values.push(...modeValues);
            }
        });
        if (!values.length) return;
        const elo = Math.round(values.reduce((a,b)=>a+b,0)/values.length);
        rows.push({ id: record.id, nome: name, tag: String(clan.tag || ""), elo,
            division: bmcDivision(elo), modeScores, memberCount: Array.isArray(clan.members) ? clan.members.length : 0,
            imageUrl: typeof clan.imageUrl === "string" ? clan.imageUrl : "" });
    });
    return rows.sort((a,b)=>b.elo-a.elo || a.nome.localeCompare(b.nome,"pt-BR"));
}

function bmcRenderClanEloRanking(ranking) {
    const top = document.getElementById("top-three-container");
    const list = document.getElementById("leaderboard-list");
    if (!top || !list) return;
    top.innerHTML = ""; list.innerHTML = "";
    ranking.slice(0,3).forEach((clan,index) => {
        const card = document.createElement("div");
        card.className = `top-card place-${index+1}`;
        const image = clan.imageUrl ? `<img src="${clan.imageUrl}" class="top-avatar" alt="">` : `<div class="top-avatar clan-placeholder">${clan.nome.slice(0,1).toUpperCase()}</div>`;
        card.innerHTML = `<div class="top-medal">#${index+1}</div>${image}<h2>${clan.nome}</h2><p>${clan.memberCount} membros</p><span>${clan.elo} Elo · ${clan.division}</span>`;
        top.appendChild(card);
    });
    if (!ranking.length) {
        list.innerHTML = '<p class="no-players">Nenhum Clã possui Elo registrado nesta temporada para os filtros selecionados.</p>';
        return;
    }
    ranking.forEach((clan,index) => {
        const card = document.createElement("div");
        card.className = `ranking-card division-${bmcDivisionClass(clan.division)}`;
        const details = Object.entries(clan.modeScores).map(([mode,elo])=>`<span class="ranked-mode-chip">${BMC_RANKED_MODES[mode]}: ${elo}</span>`).join("");
        const image = clan.imageUrl ? `<img src="${clan.imageUrl}" class="ranking-avatar" alt="">` : `<div class="ranking-avatar clan-placeholder">${clan.nome.slice(0,1).toUpperCase()}</div>`;
        card.innerHTML = `<div class="ranking-position">#${index+1}</div>${image}<div class="ranking-info"><div class="ranking-name">${clan.nome}${clan.tag ? ` [${clan.tag}]` : ""}</div><div class="ranking-device">${clan.memberCount} membros</div><div class="ranking-modes">${clan.division}</div><div class="ranked-mode-scores">${details}</div></div><div class="ranking-tier ranked-division">${clan.division}</div><div class="ranking-points">${clan.elo}<br><small>Elo</small></div>`;
        list.appendChild(card);
    });
}

function bmcRenderEloRanking(ranking) {
    const topContainer = document.getElementById("top-three-container");
    const listContainer = document.getElementById("leaderboard-list");
    if (!topContainer || !listContainer) return;
    topContainer.innerHTML = "";
    listContainer.innerHTML = "";
    ranking.slice(0, 3).forEach((player, index) => {
        const card = document.createElement("div");
        card.className = `top-card place-${index + 1}`;
        card.innerHTML = `<div class="top-medal">#${index + 1}</div><img src="${getPlayerAvatar({ nome: player.nome }, 120)}" class="top-avatar" alt="${player.nome}"><h2>${player.nome}</h2><span>${player.elo} Elo · ${player.division}</span>`;
        card.classList.add("ranked-player-clickable", `division-${bmcDivisionClass(player.division)}`);
        card.tabIndex = 0;
        card.setAttribute("role", "button");
        card.setAttribute("aria-label", `Ver perfil Ranked de ${player.nome}`);
        card.addEventListener("click", () => bmcOpenRankedPlayer(player));
        card.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); bmcOpenRankedPlayer(player); } });
        topContainer.appendChild(card);
    });
    if (!ranking.length) {
        listContainer.innerHTML = '<p class="no-players">Nenhum jogador tem Elo registrado nesta temporada para os filtros selecionados.</p>';
        return;
    }
    ranking.forEach((player, index) => {
        const card = document.createElement("div");
        card.className = `ranking-card rank-${index + 1} ranked-player-clickable division-${bmcDivisionClass(player.division)}`;
        card.tabIndex = 0;
        card.setAttribute("role", "button");
        card.setAttribute("aria-label", `Ver perfil Ranked de ${player.nome}`);
        const modeDetails = Object.entries(player.modeScores).map(([mode, elo]) => `<span class="ranked-mode-chip">${BMC_RANKED_MODES[mode]}: ${elo}</span>`).join("");
        card.innerHTML = `<div class="ranking-position">#${index + 1}</div><img src="${getPlayerAvatar({ nome: player.nome }, 100)}" class="ranking-avatar" alt="${player.nome}"><div class="ranking-info"><div class="ranking-name">${player.nome}</div><div class="ranking-modes">${player.division}</div><div class="ranked-mode-scores">${modeDetails}</div></div><div class="ranking-tier ranked-division">${player.division}</div><div class="ranking-points">${player.elo}<br><small>Elo</small></div>`;
        const avatar = card.querySelector("img");
        avatar.addEventListener("error", () => { avatar.onerror = null; avatar.src = `https://minotar.net/avatar/${encodeURIComponent(player.nome)}/100`; });
        card.addEventListener("click", () => bmcOpenRankedPlayer(player));
        card.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); bmcOpenRankedPlayer(player); } });
        listContainer.appendChild(card);
    });
}

function bmcDivisionClass(division) {
    return String(division || "bronze-iv").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function bmcOpenRankedPlayer(player) {
    const modal = document.getElementById("player-modal");
    const body = document.getElementById("player-modal-body");
    if (!modal || !body) return;
    const profile = player.rankedProfile || {};
    const season = player.rankedSeason || bmcCurrentSeason || {};
    const avatar = getPlayerAvatar({ nome: player.nome }, 150);
    const formatNames = { 1: "1v1", 2: "2v2", 3: "3v3" };
    const modeSections = Object.entries(BMC_RANKED_MODES).map(([mode, label]) => {
        const formats = [1, 2, 3].map(format => {
            const raw = profile[`rankedElo_${season.id}_${mode}_${format}`];
            const elo = raw === undefined || raw === null || !Number.isFinite(Number(raw)) ? null : Math.round(Number(raw));
            const division = elo === null ? "Sem ranking" : bmcDivision(elo);
            return `<div class="ranked-format-card ${elo === null ? "is-unranked" : `division-${bmcDivisionClass(division)}`}" >
                <span class="ranked-format-name">${formatNames[format]}</span>
                <strong>${elo === null ? "—" : `${elo} Elo`}</strong>
                <span class="ranked-format-division">${division}</span>
            </div>`;
        }).join("");
        const modeValues = [1,2,3].map(format => profile[`rankedElo_${season.id}_${mode}_${format}`]).filter(v => v !== undefined && v !== null && Number.isFinite(Number(v))).map(Number);
        const modeAverage = modeValues.length ? Math.round(modeValues.reduce((a,b)=>a+b,0)/modeValues.length) : null;
        return `<section class="ranked-profile-mode">
            <div class="ranked-profile-mode-heading"><h3>${label}</h3><span class="ranked-mode-average ${modeAverage === null ? "is-unranked" : `division-${bmcDivisionClass(bmcDivision(modeAverage))}`}">${modeAverage === null ? "Sem Elo" : `${modeAverage} Elo · ${bmcDivision(modeAverage)}`}</span></div>
            <div class="ranked-format-grid">${formats}</div>
        </section>`;
    }).join("");
    body.innerHTML = `<div class="ranked-profile-modal division-${bmcDivisionClass(player.division)}">
        <div class="ranked-profile-header"><img class="modal-player-avatar" src="${avatar}" alt="Skin de ${player.nome}"><div class="ranked-profile-title"><span class="ranked-profile-eyebrow">BMC RANKED · ${bmcSeasonLabel(season)}</span><h2>${player.nome}</h2></div></div>
        <div class="ranked-profile-overall"><span>Elo geral</span><strong>${player.elo}</strong><span class="ranked-division-badge division-${bmcDivisionClass(player.division)}">${player.division}</span></div>
        <div class="ranked-profile-modes"><h3>Desempenho por modo</h3>${modeSections}</div>
        <p class="ranked-profile-footnote">Os valores mostram o Elo salvo em cada formato nesta temporada.</p>
    </div>`;
    const img = body.querySelector(".modal-player-avatar");
    img?.addEventListener("error", () => { img.onerror = null; img.src = `https://minotar.net/avatar/${encodeURIComponent(player.nome)}/150`; });
    modal.classList.add("active", "modal-ranked-open");
    document.body.classList.add("modal-open");
}

function bmcRenderEloStats(ranking) {
    const total = document.getElementById("total-players");
    if (total) total.textContent = ranking.length;
    atualizarStatusStats();
}

function bmcUpdateModeOptions() {
    const select = document.getElementById("mode-filter");
    if (!select) return;
    const selected = select.value;
    if (bmcRankingType === "elo") {
        select.innerHTML = '<option value="overall">Overall Ranked</option>' + Object.entries(BMC_RANKED_MODES).map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
        select.value = BMC_RANKED_MODES[selected] ? selected : "overall";
        filtroModo = select.value;
    } else {
        select.innerHTML = '<option value="overall">Overall</option>' + BMC_TIER_MODE_OPTIONS.map(mode => `<option value="${mode}">${mode}</option>`).join("");
        select.value = BMC_TIER_MODE_OPTIONS.includes(selected) || selected === "overall" ? selected : "overall";
        filtroModo = select.value;
    }
}


/* =====================================================
   ALL TIME — ranking histórico da BMC
   Lê as listas publicadas pela staff no bot
   (coleção bmcAllTimeRankings). É independente das
   temporadas Ranked e do ranking atual.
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
        seasonStatus.innerHTML = `<strong>ALL TIME</strong><span>Ranking histórico da BMC • até ${BMC_ALL_TIME_MAX} jogadores</span><span>Não depende da temporada atual</span>`;
    }
}

const bmcOriginalAplicarFiltros = aplicarFiltros;
aplicarFiltros = function() {
    if (rankingTypeFilter && rankingTypeFilter.value === "tiers" && rankingPeriodFilter && rankingPeriodFilter.value === "alltime") {
        bmcRankingType = "tiers";
        bmcRankingPeriod = "alltime";
        if (eloScopeWrap) eloScopeWrap.hidden = true;
        if (seasonFilterWrap) seasonFilterWrap.hidden = true;
        bmcToggleTierOnlyFilters(true);
        const title = document.querySelector(".top-three .section-title");
        if (title) title.textContent = "Top 3 ALL TIME";
        const listTitle = document.querySelector(".players-list .section-title");
        if (listTitle) listTitle.textContent = "Ranking ALL TIME";
        if (!bmcAllTimeReady) {
            const list = document.getElementById("leaderboard-list");
            if (list) list.innerHTML = '<p class="no-players">Carregando ranking ALL TIME...</p>';
            return;
        }
        bmcRenderAllTime();
        return;
    }
    bmcToggleTierOnlyFilters(false);
    bmcRankingPeriod = rankingPeriodFilter?.value === "alltime" ? "alltime" : "current";
    if (rankingPeriodWrap) rankingPeriodWrap.hidden = !!(rankingTypeFilter && rankingTypeFilter.value === "elo");
    if (rankingTypeFilter && rankingTypeFilter.value === "elo") {
        bmcRankingType = "elo";
        if (seasonFilterWrap) seasonFilterWrap.hidden = false;
        bmcRefreshSeasonStatus();
        if (!bmcSeasonDataReady || !bmcRankedProfilesReady) {
            const list = document.getElementById("leaderboard-list");
            if (list) list.innerHTML = '<p class="no-players">Carregando dados da BMC Ranked...</p>';
            return;
        }
        if (eloScopeWrap) eloScopeWrap.hidden = false;
        if (bmcEloScope === "clans") {
            if (!bmcClanRecordsReady) {
                const list = document.getElementById("leaderboard-list");
                if (list) list.innerHTML = '<p class="no-players">Carregando ranking dos Clãs...</p>';
                return;
            }
            const clanRanking = bmcBuildClanEloRanking();
            bmcRenderEloStats(clanRanking);
            bmcRenderClanEloRanking(clanRanking);
        } else {
            const ranking = bmcBuildEloRanking();
            bmcRenderEloStats(ranking);
            bmcRenderEloRanking(ranking);
        }
        const title = document.querySelector(".top-three .section-title");
        if (title) title.textContent = bmcEloScope === "clans" ? "Top 3 Clãs • Ranked Elo" : "Top 3 Ranked Elo";
        const listTitle = document.querySelector(".players-list .section-title");
        if (listTitle) listTitle.textContent = bmcEloScope === "clans" ? "Ranking de Clãs" : "Ranking Ranked Elo";
        return;
    }
    bmcRankingType = "tiers";
    if (rankingPeriodWrap) rankingPeriodWrap.hidden = false;
    if (eloScopeWrap) eloScopeWrap.hidden = true;
    if (seasonFilterWrap) seasonFilterWrap.hidden = true;
    if (seasonStatus) seasonStatus.hidden = true;
    const title = document.querySelector(".top-three .section-title");
    if (title) title.textContent = "Top 3 Players";
    const listTitle = document.querySelector(".players-list .section-title");
    if (listTitle) listTitle.textContent = "Ranking";
    return bmcOriginalAplicarFiltros();
};

if (rankingTypeFilter) {
    rankingTypeFilter.addEventListener("change", () => {
        bmcRankingType = rankingTypeFilter.value;
        bmcUpdateModeOptions();
        if (rankingPeriodWrap) rankingPeriodWrap.hidden = rankingTypeFilter.value === "elo";
        aplicarFiltros();
    });
}
if (rankingPeriodFilter) {
    rankingPeriodFilter.value = "current";
    rankingPeriodFilter.addEventListener("change", () => {
        bmcRankingPeriod = rankingPeriodFilter.value === "alltime" ? "alltime" : "current";
        aplicarFiltros();
    });
}
if (eloScopeFilter) {
    eloScopeFilter.addEventListener("change", () => {
        bmcEloScope = eloScopeFilter.value === "clans" ? "clans" : "players";
        aplicarFiltros();
    });
}
if (seasonFilter) {
    seasonFilter.addEventListener("change", () => {
        bmcSelectedSeasonDoc = seasonFilter.value;
        bmcRefreshSeasonStatus();
        aplicarFiltros();
    });
}

onSnapshot(collection(db, "profiles"), snapshot => {
    bmcRankedProfiles = snapshot.docs.map(item => ({ id: item.id, data: item.data() || {} }));
    bmcRankedProfilesReady = true;
    if (bmcRankingType === "elo") aplicarFiltros();
}, error => console.error("Erro ao carregar perfis Ranked:", error));

// Histórico de torneios: a coleção e os campos seguem o bot BMC V2.
onSnapshot(collection(db, "bmcTournaments"), snapshot => {
    bmcTournamentRecords = snapshot.docs.map(item => ({ id: item.id, data: item.data() || {} }));
    if (document.getElementById("player-modal")?.classList.contains("active")) {
        // O próximo clique no jogador sempre abrirá o perfil com os dados atualizados.
    }
}, error => console.error("Erro ao carregar histórico de torneios:", error));

onSnapshot(collection(db, "clans"), snapshot => {
    bmcClanRecords = snapshot.docs.map(item => ({ id: item.id, data: item.data() || {} }));
    bmcClanRecordsReady = true;
    if (bmcRankingType === "elo" && bmcEloScope === "clans") aplicarFiltros();
}, error => {
    console.error("Erro ao carregar Clãs:", error);
    bmcClanRecordsReady = true;
});

// ALL TIME: listas históricas publicadas pelo bot. Exige leitura pública em bmcAllTimeRankings nas regras do Firestore.
onSnapshot(collection(db, "bmcAllTimeRankings"), snapshot => {
    bmcAllTimeDocs = {};
    snapshot.docs.forEach(item => { bmcAllTimeDocs[item.id] = item.data() || {}; });
    bmcAllTimeReady = true;
    if (bmcRankingType === "tiers" && rankingPeriodFilter?.value === "alltime") aplicarFiltros();
}, error => {
    console.error("Erro ao carregar ALL TIME (verifique as regras de leitura de bmcAllTimeRankings):", error);
    bmcAllTimeReady = true;
    if (bmcRankingType === "tiers" && rankingPeriodFilter?.value === "alltime") aplicarFiltros();
});

onSnapshot(collection(db, "rankedSeasons"), snapshot => {
    bmcRankedSeasons = snapshot.docs.map(item => ({ docId: item.id, data: item.data() || {} }));
    const currentDoc = bmcRankedSeasons.find(item => item.docId === "current");
    bmcCurrentSeason = currentDoc?.data || null;
    bmcSeasonDataReady = true;
    bmcPopulateSeasonFilter();
    bmcRefreshSeasonStatus();
    if (bmcRankingType === "elo") aplicarFiltros();
}, error => {
    console.error("Erro ao carregar temporadas Ranked:", error);
    bmcSeasonDataReady = true;
    bmcRefreshSeasonStatus();
});

/* Estilos auxiliares da seção Ranked */
const bmcRankedStyle = document.createElement("style");
bmcRankedStyle.textContent = `
.bmc-extra-filters{margin-top:14px;display:flex;gap:14px;flex-wrap:wrap}
.ranked-season-status{margin:16px auto 0;padding:12px 16px;border:1px solid rgba(54,207,10,.25);border-radius:12px;background:rgba(54,207,10,.06);display:flex;gap:14px;flex-wrap:wrap;align-items:center;color:var(--text-color,#e5e7eb);font-size:13px}
.ranked-season-status[hidden],#season-filter-wrap[hidden]{display:none!important}
.ranked-season-status strong{color:#36cf0a}.ranked-mode-scores{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px}.ranked-mode-chip{font-size:11px;padding:4px 7px;border-radius:6px;background:rgba(255,255,255,.06);color:#d1d5db}.ranked-division{font-size:11px;max-width:90px;text-align:center}.ranking-points small{font-size:10px;opacity:.75}
`;
document.head.appendChild(bmcRankedStyle);
console.log("BMC Ranked seasons connected to the leaderboard.");


document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        const modal = document.getElementById("player-modal");
        if (modal?.classList.contains("active")) {
            modal.classList.remove("active", "modal-ranked-open");
            document.body.classList.remove("modal-open");
        }
    }
});


// Estado inicial explícito: abrir sempre em Tiers, período Atual e jogadores Ativos.
if (rankingTypeFilter) rankingTypeFilter.value = "tiers";
if (rankingPeriodFilter) rankingPeriodFilter.value = "current";
if (rankingPeriodWrap) rankingPeriodWrap.hidden = false;
const statusFilterInicial = document.getElementById("status-filter");
if (statusFilterInicial) statusFilterInicial.value = "active";
filtroStatus = "active";
