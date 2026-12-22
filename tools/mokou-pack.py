#!/usr/bin/env python3
# Builds characters/touhou/mokou/character.json from the sprite and voice files in
# characters/touhou/mokou/. Run from the project root: python3 tools/mokou-pack.py
import json, struct, os

D = 'characters/touhou/mokou'
dims = {}
for f in os.listdir(D):
    if f.endswith('.gif'):
        b = open(os.path.join(D, f), 'rb').read(10)
        w, h = struct.unpack('<HH', b[6:10])
        dims[f] = (w, h)

# Animation names the engine asks for, mapped to the GIFs in her folder.
ANIMS = [
    # name, file, fps, pivot x, pivot y, count, once
    ('idle', 'mokouidle.gif', 10, 166, 394, None, False),
    ('walk', 'mokouwalk.gif', 9, 148, 390, None, False),
    ('walkback', 'mokouwalk.gif', 9, 148, 390, None, False),
    ('crouch', 'mokoucrouch.gif', 24, 116, 276, 1, False),
    ('block', 'mokouguard.gif', 20, 112, 368, None, False),
    ('crouchblock', 'mokouguard.gif', 14, 112, 368, None, False),
    ('dash', 'mokoudash.gif', 22, 192, 300, None, False),
    ('dashback', 'mokoudash.gif', 18, 192, 300, None, False),
    ('jump', 'mokoujumpandfall.gif', 10, 154, 396, None, False),
    ('fall', 'mokoujumpandfall.gif', 10, 154, 396, None, False),
    ('hit', 'mokoupain.gif', 10, 132, 388, None, True),
    ('launch', 'mokoupain.gif', 16, 132, 388, None, True),
    ('knockdown', 'mokoudeath.gif', 24, 156, 180, 1, False),
    ('getup', 'mokoucrouch.gif', 16, 116, 276, None, False),
    ('ko', 'mokoudeath.gif', 10, 156, 180, None, False),
    ('intro', 'mokouintro.gif', 12, 208, 380, None, True),
    ('win', 'mokouwin.gif', 12, 196, 400, None, True),
    ('5L', 'mokoulight.gif', 34, 154, 384, None, False),
    ('5M', 'mokoumedium.gif', 28, 198, 400, None, False),
    ('5H', 'mokouheavy.gif', 22, 188, 420, None, False),
    ('2L', 'mokoucrouchlight.gif', 32, 152, 288, None, False),
    ('2M', 'mokoucrouchmed.gif', 26, 232, 272, None, False),
    ('2H', 'mokoulauncher.gif', 22, 216, 400, None, False),
    ('jL', 'mokouairlight.gif', 30, 194, 296, None, False),
    ('jM', 'mokouairmed.gif', 26, 204, 384, None, False),
    ('jH', 'mokouairheavy.gif', 22, 210, 388, None, False),
    ('jS', 'mokouairstomp.gif', 22, 196, 428, None, False),
    ('236S', 'mokouflamepalm.gif', 20, 212, 384, None, False),
    ('214S', 'mokouflamepillar.gif', 18, 170, 396, None, False),
    ('623S', 'mokouflameupper.gif', 24, 196, 396, None, False),
    ('SP1', 'mokouflamebeam.gif', 18, 176, 384, None, False),
    ('SP2', 'mokoudash.gif', 22, 192, 300, None, False),
    ('SP3', 'mokoupheonix.gif', 16, 202, 452, None, True),
    ('SP3_PHOENIX', 'mokoupheonix.gif', 16, 202, 452, None, True),
    ('VANISH', 'mokouidle.gif', 20, 166, 394, None, False),
    ('BURST', 'mokoupheonix.gif', 22, 202, 452, None, False),
    ('PK_HOP', 'mokoudash.gif', 24, 192, 300, None, False),
    ('PK_SLIDE', 'mokouslide.gif', 26, 122, 276, None, False),
    ('PK_TUNNEL', 'mokouroll.gif', 28, 192, 304, None, False),
    ('PK_SPRING', 'mokoujumpandfall.gif', 24, 154, 396, None, False),
    ('PK_AIRFLIP', 'mokoujumpandfall.gif', 24, 154, 396, None, False),
    ('PK_VAULT', 'mokouairmed.gif', 26, 204, 384, None, False),
    ('PK_CLING', 'mokouwallcling.gif', 12, 144, 360, None, False),
    ('PK_WALLKICK', 'mokouheavy.gif', 24, 188, 420, None, False),
    ('PK_WALLRUN', 'mokouwallcling.gif', 20, 144, 360, None, False),
    ('PK_DIVE_L', 'mokouairlight.gif', 26, 194, 296, None, False),
    ('PK_DIVE_H', 'mokouairstomp.gif', 24, 196, 428, None, False),
    ('2M@slide', 'mokouslide.gif', 24, 122, 276, None, False),
    ('5H@slide', 'mokoulauncher.gif', 22, 216, 400, None, False),
    ('5L@tunnel', 'mokoulight.gif', 34, 154, 384, None, False),
    ('2L@tunnel', 'mokoucrouchlight.gif', 32, 152, 288, None, False),
    ('5M@tunnel', 'mokoumedium.gif', 28, 198, 400, None, False),
]
sources = {}
for name, file, fps, px, py, count, once in ANIMS:
    w, h = dims[file]
    d = {'src': file, 'pivot': [px, py], 'fps': fps}
    if count:
        d['count'] = count
    if once:
        d['once'] = True
    sources[name] = d

Z = {'hit': 0, 'block': 0, 'whiff': 0}
moves = {}

pack = {
    'id': 'mokou',
    'name': 'FUJIWARA NO MOKOU',
    'tag': 'THE IMMORTAL OF THE BAMBOO FOREST',
    'series': 'TOUHOU PROJECT',
    'arcade': {'rank': 5, 'stage': 'bamboo'},
    'style': 'HONEST BRAWLER / PARKOUR + FIRE',
    'signature': 'PLAIN NORMALS, THREE FIRE SPECIALS, AND THE MOST VARIED MOVEMENT ON THE ROSTER. BURN THEM, DETONATE THE STACKS, AND DO NOT STAY DOWN.',
    'easeOfUse': {'level': 4, 'label': 'HARD'},
    'lore': 'Fujiwara no Mokou drank the Hourai elixir long ago and has been trying to die ever since. It never takes. She lives in the bamboo forest of the lost, wards off its guides with fire, and fights like someone with nothing left to lose and all the time in the world.',
    'mechanics': [
        {'name': 'PARKOUR (D)', 'text': 'D is the parkour button. A TAP (released within 6 frames) is parkour; a HOLD past 8 frames charges super meter. On the ground: forward = CINDER SLIDE, down = TUNNEL ROLL, up = RISING SPRING, neutral = FLARE HOP, back = ASHEN STEP (one bar). In the air: near a wall holding toward it = WALL CLING, over the foe head = HEAD VAULT, otherwise = AIR FLIP. D in hitstun is still PHOENIX FLARE (burst); D while blocking is still a pushblock.'},
        {'name': 'WALL CLING', 'text': 'Sticks to a wall for up to 40 frames with a slow slide. D = WALL KICK, up + D = WALL RUN (60 px up, then a 220 px arc toward the foe), L or M = WALL POKE, H = PLUNGING FLAME KICK, release = drop.'},
        {'name': 'FLOW WINDOWS', 'text': 'Every parkour action opens a 12-frame FLOW window (16 in PHOENIX). Listed moves come out at once, and some normals become variants: after PK_SLIDE, 2M is SLIDE KICK and 5H is RISING HEEL; after PK_TUNNEL, 5L, 2L and 5M come out facing the foe again.'},
        {'name': 'AIR BUDGET AND LIMITS', 'text': 'Two air parkour actions per air time (AIR FLIP, VAULT, WALL KICK, WALL RUN each cost one; CLING is free). Each parkour id once per combo, at most six per combo, +0.06 combo scaling step each, and a 28-frame parkour cooldown after landing from an air parkour action. Parkour gives no meter.'},
        {'name': 'BURN', 'text': 'Burn stacks up to 3 (4 in PHOENIX). Each stack deals 4 damage every 20 frames, ignores combo scaling, adds no hit-stop, stun or combo hit, and NEVER kills (stops at 1 HP). All stacks expire 240 frames after the last one applied. Blocked fire applies no burn.'},
        {'name': 'DETONATE', 'text': 'RISING PHOENIX KICK (623S) consumes all burn stacks on hit for +10 damage per stack and a bigger launch, then the foe is immune to burn for 90 frames. The Level 3 finisher also consumes the stacks inside its total.'},
        {'name': 'PHOENIX - NOT OVER YET', 'text': 'Once per round, the first time her health is at or below 20 percent: when she next leaves stun or wakes up, both fighters freeze for 20 frames and PHOENIX turns on until the round ends. +20 percent damage, burn cap 4 and burn ticks x1.5, parkour cooldown halved, flow windows +4 frames, +50 meter and +25 percent meter gain, and SP3 becomes UNDYING PHOENIX.'},
    ],
    'cinematicVariant': 'mokou-sp3',
    'healthScale': 0.55,
    'cinematicScale': 1,
    'meterGain': 1,
    'comboWindow': 52,
    'dash': False,
    'airDash': False,
    'supers': 'moves',
    'airSpecial': 'jS',
    'driveCosts': {'vanish': 100, 'burst': 100},
    'driveVanish': {'fx': 'fire', 'color': '#ffb347', 'text': 'ASHEN STEP'},
    'driveBurst': {'fx': 'fire', 'color': '#ffd25e', 'text': 'PHOENIX FLARE'},
    'stats': {'walk': 1.0, 'walkBack': 1.0, 'jump': 1.06, 'airJumps': 1, 'airDash': 0, 'guardMax': 0.9, 'fallGravityMul': 1, 'riseGravityMul': 1, 'airGravityMul': 1},
    'palette': {'body': '#e8381f', 'shade': '#9c1f14', 'edge': '#2a0d0a', 'joint': '#ffd25e', 'dark': '#5c1410', 'accent': '#fff1dc', 'ghost': '#ffb347'},
    'palettes': [
        {'name': 'CLASSIC'},
        {'name': 'ASHEN', 'note': 'GREY, WHITE AND EMBERS', 'sat': 0.28, 'val': 1.05},
        {'name': 'PALE MOON', 'note': 'SILVER AND ICE BLUE', 'rot': 190, 'sat': 0.5, 'val': 1.12},
        {'name': 'BAMBOO SHADE', 'note': 'GREEN AND GOLD', 'rot': 110, 'sat': 0.9, 'val': 1.0},
        {'name': 'GOLDEN FLAME', 'note': 'GOLD AND WHITE', 'rot': 35, 'sat': 1.15, 'val': 1.08},
        {'name': 'SCARLET NIGHT', 'note': 'DEEP RED AND BLACK', 'sat': 1.15, 'val': 0.82},
        {'name': 'VIOLET EMBER', 'note': 'PURPLE AND ORANGE', 'rot': 280, 'sat': 1.0, 'val': 1.02},
        {'name': 'SNOW PHOENIX', 'note': 'WHITE AND SILVER', 'sat': 0.15, 'val': 1.2, 'minSat': 0.1},
    ],
    'intro': {
        'p1': ["DON'T WASTE MY TIME.", "I'VE DIED MORE TIMES THAN YOU'VE FOUGHT."],
        'p2': ['ANOTHER ONE. FINE.'],
        'win': ["TOO SLOW. EVERYONE'S TOO SLOW.", 'GO HOME. I HAVE SOMEONE ELSE TO BURN.'],
        'draw': ["...WE'LL FINISH THIS LATER."],
    },
    'theme': {
        'backdrop': 'bamboo', 'motif': 'fire', 'glow': '#ff8a3c',
        'driveRush': {'main': '#ff7a2f', 'hot': '#ffe08a', 'deep': '#6e1c07', 'light': '#fff1dc', 'accent': '#ffd25e', 'dark': '#2b0f05'},
        'superTag': 'UNDYING PHOENIX',
    },
    'idleVoice': {'after': 300, 'chance': 0.5},
    'voice': {
        'intro': 'mokouannoyed.mp3',
        '5H': 'mokoueffort.mp3',
        '236S': 'mokouitshot.mp3',
        '214S': 'mokoumatchstick.mp3',
        '623S': 'mokoueffort.mp3',
        'jS': 'mokoueffort.mp3',
        'VANISH': 'mokouole.mp3',
        'BURST': 'mokoupheonix.mp3',
        'stateActivate': 'mokoupheonix.mp3',
        'SP1': 'mokouyo.mp3',
        'SP2': 'mokousuper.mp3',
        'SP3': 'mokoupheonix.mp3',
        'SP3_PHOENIX': 'mokoupheonix.mp3',
        'win': ['mokourelaxedlaugh.mp3', 'mokoutease.mp3', 'mokouhappy.mp3'],
        'lose': 'mokoudeath.mp3',
        'draw': 'mokoudeath.mp3',
        'hurt': ['mokoupain1.mp3', 'mokoupain2.mp3', 'mokoupain3.mp3', 'mokoupain4.mp3'],
        'block': ['mokoueffort.mp3', 'mokoutoohot.mp3'],
        'idle': 'mokoubored.mp3',
        'l3Taunt': 'mokouhashtag.mp3',
        'l3Count': 'mokougermancounting.mp3',
        'l3Burn': 'mokoushutup.mp3',
        'l3Back': 'mokouole.mp3',
    },
    'statuses': [
        {'id': 'burn', 'name': 'BURN', 'kind': 'dot', 'fire': True, 'color': '#ff8a3c', 'max': 3, 'duration': 240, 'every': 20, 'dmg': 4, 'minHealth': 1},
    ],
    'parkour': {'tapMax': 6, 'holdMin': 8, 'airBudget': 2, 'comboLimit': 6, 'comboScaleStep': 0.06, 'landingCooldown': 28, 'wallRange': 32, 'clingFrames': 40, 'clingSlide': 0.4, 'flowWindow': 12},
    'flow': {
        'window': 12, 'bonusFrames': 4,
        'follow': {
            'PK_HOP': ['jL', 'jM', 'jH', 'jS', 'PK_CLING'],
            'PK_SLIDE': ['2M', '5H', '623S', '214S', 'PK_SPRING'],
            'PK_TUNNEL': ['5L', '2L', '5M'],
            'PK_SPRING': ['jL', 'jM', 'jH', 'jS', 'PK_VAULT', 'PK_CLING'],
            'PK_AIRFLIP': ['jL', 'jM', 'jH', 'jS', 'PK_VAULT', 'PK_CLING'],
            'PK_WALLKICK': ['jL', 'jM', 'jH', 'jS', 'PK_AIRFLIP', 'PK_VAULT'],
            'PK_WALLRUN': ['jL', 'jM', 'jH', 'jS', 'PK_AIRFLIP', 'PK_VAULT'],
            'PK_VAULT': ['jM', 'jH', 'jS', 'PK_AIRFLIP'],
            'PK_DIVE_L': ['jL', 'jM', 'jH', 'jS', 'PK_AIRFLIP', 'PK_VAULT'],
            'PK_DIVE_H': ['jL', 'jM', 'jH', 'jS', 'PK_AIRFLIP', 'PK_VAULT'],
            'PK_CLING': ['PK_WALLKICK', 'PK_WALLRUN', 'PK_DIVE_L', 'PK_DIVE_H'],
            'jS': ['jL', 'jM', 'jH'],
        },
        'variants': {
            '2M': {'from': 'PK_SLIDE', 'id': '2M@slide'},
            '5H': {'from': 'PK_SLIDE', 'id': '5H@slide'},
            '5L': {'from': 'PK_TUNNEL', 'id': '5L@tunnel'},
            '2L': {'from': 'PK_TUNNEL', 'id': '2L@tunnel'},
            '5M': {'from': 'PK_TUNNEL', 'id': '5M@tunnel'},
        },
    },
    'states': [{
        'id': 'phoenix', 'name': 'NOT OVER YET', 'oncePerRound': True,
        'trigger': {'healthPct': 0.20, 'when': ['hitstunEnd', 'blockstunEnd', 'wakeup'], 'freeze': 20},
        'duration': 'round',
        'activation': {'meter': 50, 'banner': 'NOT OVER YET', 'bannerSub': 'PHOENIX', 'bannerFrames': 40, 'bannerColor': '#ffd25e', 'color': '#ffd25e', 'cue': 'expL', 'voice': 'stateActivate', 'flash': 0.3},
        'mods': {'damageMul': 1.2, 'meterGainMul': 1.25, 'parkourCooldownMul': 0.5, 'flowBonus': 4, 'statusCap': {'burn': 4}, 'statusTickMul': {'burn': 1.5}},
        'replaceMoves': {'SP3': 'SP3_PHOENIX'},
    }],
    'vfxProfile': {
        'petals': False,
        'fire': {
            'phoenixState': 'phoenix',
            'palette': {'core': '#fffbe8', 'gold': '#ffe08a', 'orange': '#ff9a3c', 'crimson': '#e8381f', 'ash': '#3a2a28', 'glow': '#ff9a3c'},
            'phoenix': {'core': '#ffffff', 'gold': '#fff3c0', 'inner': '#bfe6ff', 'orange': '#ffd25e', 'crimson': '#ff9a3c', 'ash': '#6a5a4e', 'glow': '#ffd86a'},
            'trails': {
                '623S': {'fx': 'rise', 'every': 2, 'from': 5, 'to': 14, 'dx': 10, 'dy': 20},
                'PK_SPRING': {'fx': 'rise', 'every': 3, 'from': 2, 'to': 20, 'dy': 6},
                'PK_WALLKICK': {'fx': 'rise', 'every': 2, 'from': 2, 'to': 12, 'dy': 10},
                'PK_AIRFLIP': {'fx': 'rise', 'every': 3, 'from': 12, 'to': 18, 'dy': 16},
                'jS': {'fx': 'diveTrail', 'every': 1, 'from': 9, 'to': 33, 'dx': 12, 'dy': 22},
                'PK_DIVE_H': {'fx': 'diveTrail', 'every': 1, 'from': 8, 'to': 22, 'dx': 12, 'dy': 22},
                'PK_DIVE_L': {'fx': 'rise', 'every': 2, 'from': 4, 'to': 12, 'dy': 18},
                'SP2': {'fx': 'wake', 'every': 1, 'from': 22, 'to': 46, 'dy': 4},
                'SP1': {'fx': 'rise', 'every': 2, 'from': 8, 'to': 20, 'dx': 8, 'dy': 14},
                'PK_SLIDE': {'fx': 'moltenStreak', 'every': 2, 'from': 2, 'to': 18, 'dy': 2},
                'PK_TUNNEL': {'fx': 'moltenStreak', 'every': 3, 'from': 2, 'to': 20, 'dy': 2},
            },
            'moveEvents': {
                '214S': [{'frame': 18, 'fx': 'pillar', 'dx': 95, 'dy': 0}],
                'SP1': [{'frame': 8, 'fx': 'featherBurst', 'dx': 24, 'dy': 46, 'count': 10}],
                'SP2': [{'frame': 2, 'fx': 'tell', 'dy': 6}, {'frame': 22, 'fx': 'featherBurst', 'dy': 40, 'count': 6}],
            },
            'landFlame': ['jS', 'PK_DIVE_H'],
            'wings': {'segments': 10, 'len': 46, 'idle': 0.55, 'flare': 1,
                      'flareMoves': ['623S', 'SP1', 'SP2', 'SP3', 'SP3_PHOENIX', 'PK_SPRING', 'PK_WALLKICK', 'PK_WALLRUN', 'PK_DIVE_H', 'jS'],
                      'foldMoves': ['PK_SLIDE', 'PK_TUNNEL', '2M@slide']},
        },
    },
    'ai': {'archetype': 'parkour', 'reaction': [9, 18], 'variety': 0.35, 'library': ['5L', '5M', '5H', '236S', '214S', '623S'], 'detonateAt': 2, 'useFireOnBlock': True, 'slidesUnderShots': True, 'springOver': True, 'wallEscape': True, 'vaultAfterLauncher': True},
    'tutorial': {
        'outro': 'GOOD. NOW GO HOME. I HAVE SOMEONE ELSE TO BURN.',
        'lessons': [
            {'title': 'PARKOUR HOP', 'say': 'TAP O. A TAP IS PARKOUR. A HOLD CHARGES METER.', 'prompt': 'TAP O', 'goals': [['use:PK_HOP', 'TAP O: FLARE HOP']]},
            {'title': 'CINDER SLIDE', 'say': 'HOLD FORWARD AND TAP O. THEN PRESS K TO TURN IT INTO A SLIDE KICK.', 'prompt': 'FORWARD + O, THEN K', 'goals': [['use:PK_SLIDE', 'FORWARD + O: CINDER SLIDE'], ['use:2M@slide', 'FLOW: SLIDE KICK']]},
            {'title': 'RISING SPRING', 'say': 'HOLD UP AND TAP O. YOU GO OVER THEM. FOLLOW WITH AIR ATTACKS.', 'prompt': 'UP + O', 'goals': [['use:PK_SPRING', 'UP + O: RISING SPRING']]},
            {'title': 'BURN', 'say': 'PRESS S FOR A PHOENIX BIRD. DOWN AND S FOR A FLAME PILLAR. THE PILLAR BURNS TWICE.', 'prompt': 'S, THEN DOWN + S', 'goals': [['use:236S', 'THROW A PHOENIX BIRD'], ['use:214S', 'ERUPT A FLAME PILLAR']]},
            {'title': 'DETONATE', 'say': 'FORWARD AND S. THAT KICK EATS THEIR BURN FOR EXTRA DAMAGE.', 'prompt': 'FORWARD + S', 'goals': [['use:623S', 'RISING PHOENIX KICK: DETONATE']]},
            {'title': 'NOT OVER YET', 'say': 'GET HURT. BELOW TWENTY PERCENT YOU GET YOUR SECOND WIND. IT LASTS UNTIL THE ROUND ENDS.', 'prompt': 'USE YOUR LEVEL 3 SUPER', 'goals': [['use:SP3', 'UNDYING FLAME']]},
        ],
    },
    'sprite': {'type': 'gif', 'scale': 0.25, 'flip': True, 'portrait': [40, 24, 252, 250], 'sources': sources},
    'moves': moves,
}

# ---------------------------------------------------------------- numbers
moves['VANISH'] = {'name': 'ASHEN STEP', 'cmd': 'BACK + D', 'note': 'Back + D on the ground or off a connected hit. One bar. Warps behind the foe in a column of flame.', 'text': 'ASHEN STEP', 'anim': 'VANISH'}
moves['BURST'] = {'name': 'PHOENIX FLARE', 'cmd': 'D (IN HITSTUN)', 'note': 'D in hitstun. One bar. A ring of feathers blows the combo away.', 'anim': 'BURST'}

# normals: startup / active / recovery, dmg
moves['5L'] = {'name': 'EMBER JAB', 'cmd': 'L', 'note': 'Fast poke. Gatlings into 5M, 2M, 5H or 2H.', 'startup': 4, 'active': 2, 'recovery': 7, 'dmg': 26, 'hitstun': 15, 'blockstun': 11, 'hitstop': 6, 'guard': 'mid', 'push': 2, 'box': {'x': 14, 'y': 60, 'w': 36, 'h': 20}, 'step': {'vx': 0.6, 'frames': 2}, 'meter': {'hit': 12, 'block': 6, 'whiff': 3}}
moves['5M'] = {'name': 'STEP STRAIGHT', 'cmd': 'M', 'note': 'Short step into a straight punch.', 'startup': 6, 'active': 3, 'recovery': 11, 'dmg': 44, 'hitstun': 18, 'blockstun': 13, 'hitstop': 7, 'guard': 'mid', 'push': 3, 'step': {'vx': 2.0, 'frames': 4}, 'box': {'x': 14, 'y': 56, 'w': 46, 'h': 22}, 'meter': {'hit': 14, 'block': 7, 'whiff': 3}}
moves['5H'] = {'name': 'LONG KICK', 'cmd': 'H', 'note': 'Long kick. Jump cancel on hit. After PK_SLIDE it becomes RISING HEEL (launcher).', 'startup': 10, 'active': 4, 'recovery': 18, 'dmg': 78, 'hitstun': 22, 'blockstun': 16, 'hitstop': 9, 'guard': 'mid', 'push': 4.4, 'step': {'vx': 2.2, 'frames': 4}, 'box': {'x': 12, 'y': 42, 'w': 62, 'h': 34}, 'jumpCancel': True, 'meter': {'hit': 18, 'block': 9, 'whiff': 4}}
moves['2L'] = {'name': 'LOW SPARK', 'cmd': '2 + L', 'note': 'Low poke. Chains straight into 5M.', 'startup': 4, 'active': 2, 'recovery': 7, 'dmg': 22, 'hitstun': 14, 'blockstun': 10, 'hitstop': 6, 'guard': 'low', 'push': 1.8, 'box': {'x': 12, 'y': 6, 'w': 34, 'h': 18}, 'chain': ['5L', '5M'], 'gatling': ['2M', '5M', '2H'], 'meter': {'hit': 11, 'block': 5, 'whiff': 3}}
moves['2M'] = {'name': 'STEP LOW KICK', 'cmd': '2 + M', 'note': 'Low kick with a short step.', 'startup': 7, 'active': 3, 'recovery': 12, 'dmg': 40, 'hitstun': 18, 'blockstun': 13, 'hitstop': 7, 'guard': 'low', 'push': 2.6, 'step': {'vx': 1.8, 'frames': 4}, 'box': {'x': 12, 'y': 6, 'w': 40, 'h': 20}, 'chain': ['5M'], 'gatling': ['5H', '2H'], 'meter': {'hit': 14, 'block': 7, 'whiff': 3}}
moves['2H'] = {'name': 'HEAVEN LAUNCHER', 'cmd': '2 + H', 'note': 'Launcher. Follow with PK_SPRING or a chase jump.', 'startup': 9, 'active': 4, 'recovery': 16, 'dmg': 62, 'hitstun': 26, 'blockstun': 18, 'hitstop': 10, 'stop': 'launcher', 'guard': 'mid', 'push': 1.2, 'launch': {'x': 1.8, 'y': 11.6}, 'jumpCancel': True, 'step': {'vx': 1.6, 'frames': 3}, 'box': {'x': 12, 'y': 40, 'w': 52, 'h': 76}, 'gatling': [], 'meter': {'hit': 16, 'block': 8, 'whiff': 4}}
moves['jL'] = {'name': 'AIR JAB', 'cmd': 'AIR L', 'note': 'Fast air poke.', 'startup': 4, 'active': 3, 'recovery': 8, 'dmg': 24, 'hitstun': 17, 'blockstun': 12, 'hitstop': 6, 'guard': 'high', 'box': {'x': 10, 'y': 26, 'w': 38, 'h': 28}, 'push': 0.8, 'meter': {'hit': 11, 'block': 5, 'whiff': 2}}
moves['jM'] = {'name': 'AIR KICK', 'cmd': 'AIR M', 'note': 'Air kick. Good after a vault or a chase jump.', 'startup': 6, 'active': 3, 'recovery': 12, 'repeat': 2, 'dmg': 40, 'hitstun': 20, 'blockstun': 14, 'hitstop': 7, 'guard': 'high', 'box': {'x': 8, 'y': 2, 'w': 48, 'h': 46}, 'push': 1.4, 'meter': {'hit': 14, 'block': 6, 'whiff': 3}}
moves['jH'] = {'name': 'AIR HEAVY', 'cmd': 'AIR H', 'note': 'Heavy air kick. Pops the foe up for a vault or a dive. Ends most air strings.', 'startup': 9, 'active': 5, 'recovery': 4, 'dmg': 68, 'hitstun': 23, 'blockstun': 16, 'hitstop': 9, 'guard': 'high', 'box': {'x': 4, 'y': -8, 'w': 58, 'h': 68}, 'push': 1.0, 'launch': {'x': 0, 'y': 1.2}, 'meter': {'hit': 18, 'block': 8, 'whiff': 3}}
moves['jS'] = {'name': 'FLAME DIVE', 'cmd': 'AIR SPECIAL', 'note': 'Diagonal fire dive until landing. 50 dmg, burn 1, knockdown. On hit she rebounds up 40 px and a flow window opens. A small flame burns on the floor where she lands.', 'style': 'dive', 'stance': 'air', 'startup': 7, 'active': 24, 'recovery': 10, 'dmg': 50, 'hitstun': 26, 'blockstun': 16, 'hitstop': 10, 'stop': 'heavy', 'guard': 'high', 'box': {'x': 4, 'y': 0, 'w': 46, 'h': 46}, 'push': 3, 'knockdown': True, 'status': ['burn', 1], 'dive': True, 'diveVx': 1.8, 'landRecovery': 14, 'airStall': {'riseFrames': 0, 'hangFrames': 0, 'diveVy': 9.6, 'diveVx': 1.8}, 'gatling': [], 'specialCancel': False, 'superCancel': False, 'meter': {'hit': 16, 'block': 8, 'whiff': 4}, 'parkour': {'count': False, 'flowOn': 'hit', 'bounce': {'vy': 8.2}}}

# specials
moves['236S'] = {'name': 'PHOENIX BIRD', 'cmd': 'SPECIAL', 'note': 'A fire bird: speed 5.4, 140 frames, 35 dmg, burn 1, 5 chip.', 'style': 'cast', 'cancelWin': 10, 'stance': 'stand', 'startup': 14, 'active': 1, 'recovery': 28, 'dmg': 0, 'hitstun': 20, 'blockstun': 12, 'hitstop': 7, 'guard': 'mid', 'box': {'x': 0, 'y': 0, 'w': 1, 'h': 1}, 'push': 0,
                     'projectile': {'kind': 'orb', 'speed': 5.4, 'w': 34, 'h': 22, 'dmg': 35, 'hitstun': 20, 'blockstun': 12, 'hitstop': 7, 'stop': 'medium', 'guard': 'mid', 'life': 140, 'chipMul': 0.13, 'spawnY': 58, 'status': ['burn', 1], 'color': '#ff9a3c', 'cue': 'energy'},
                     'gatling': [], 'specialCancel': True, 'superCancel': True, 'meter': {'hit': 15, 'block': 8, 'whiff': 5}, 'anim': '236S'}
moves['214S'] = {'name': 'FLAME PILLAR', 'cmd': 'DOWN + SPECIAL', 'note': 'A pillar erupts 95 px ahead: 44 dmg, burn x2, a small launch. It leaves 90 frames of ground fire: 1 burn stack every 30 frames, no hitstun.', 'style': 'cast', 'cancelWin': 8, 'stance': 'stand', 'startup': 18, 'active': 6, 'recovery': 24, 'dmg': 44, 'hitstun': 22, 'blockstun': 15, 'hitstop': 9, 'stop': 'medium', 'guard': 'mid', 'box': {'x': 62, 'y': 0, 'w': 66, 'h': 140}, 'push': 1.5, 'launch': {'x': 1.4, 'y': 6.4}, 'status': ['burn', 2],
                     'projectile': {'kind': 'field', 'at': 0, 'offsetX': 95, 'spawnY': 36, 'w': 150, 'h': 72, 'dmg': 0, 'life': 90, 'speed': 0, 'color': '#ff9a3c', 'status': ['burn', 1], 'field': {'every': 30, 'status': ['burn', 1]}},
                     'gatling': [], 'specialCancel': True, 'superCancel': True, 'meter': {'hit': 18, 'block': 9, 'whiff': 6}, 'anim': '214S'}
moves['623S'] = {'name': 'RISING PHOENIX KICK', 'cmd': 'FORWARD + SPECIAL', 'note': 'Rising kick: invulnerable frames 0-8, 66 dmg, launch, burn 1. DETONATE: consumes burn stacks for +10 damage per stack and a bigger launch, then 90 frames of burn immunity. Punishable on whiff.', 'style': 'dp', 'cancelWin': 8, 'stance': 'stand', 'startup': 5, 'active': 4, 'recovery': 30, 'dmg': 66, 'hitstun': 28, 'blockstun': 18, 'hitstop': 11, 'stop': 'heavy', 'guard': 'mid', 'box': {'x': 8, 'y': 10, 'w': 50, 'h': 108}, 'push': 1.2, 'launch': {'x': 1.6, 'y': 12.2}, 'invuln': [0, 8], 'riseSelf': 3.4, 'status': ['burn', 1],
                     'detonate': {'status': 'burn', 'perStack': 10, 'launchMul': 1.24, 'immune': 90, 'color': '#ffd25e'},
                     'gatling': [], 'specialCancel': True, 'superCancel': True, 'meter': {'hit': 20, 'block': 10, 'whiff': 6}, 'anim': '623S'}

# supers
moves['SP1'] = {'name': 'FEATHER STORM', 'cmd': 'SUPER + L', 'note': 'Level 1. A kick (53) releases a fan of five fire feathers (18 each). 143 total, burn 2 on the kick.', 'style': 'super1', 'cancelWin': 8, 'stance': 'stand', 'startup': 8, 'active': 6, 'recovery': 28, 'dmg': 53, 'hitstun': 24, 'blockstun': 16, 'hitstop': 10, 'stop': 'heavy', 'guard': 'mid', 'box': {'x': 10, 'y': 34, 'w': 64, 'h': 66}, 'push': 1, 'status': ['burn', 2], 'cost': 0, 'level': 1,
                     'projectile': {'at': 2, 'count': 5, 'spreadY': 16, 'spreadV': 0, 'speed': 5.8, 'w': 24, 'h': 12, 'dmg': 18, 'hitstun': 14, 'blockstun': 10, 'hitstop': 5, 'stop': 'light', 'guard': 'mid', 'life': 70, 'chipMul': 0.13, 'spawnY': 56, 'color': '#ffe08a', 'cue': 'energy'},
                     'gatling': [], 'specialCancel': True, 'superCancel': False, 'meter': Z, 'anim': 'SP1'}
moves['SP2'] = {'name': 'INFERNO RUN', 'cmd': 'SUPER + M', 'note': 'Level 2. A 22-frame tell, then a 24-frame sprint in a flame wake (60 dmg, knockback). She rebounds off the wall and returns for a second hit (75 dmg, launch). Invulnerable frames 0-10. She never leaves the stage.', 'style': 'rush', 'cancelWin': 8, 'stance': 'stand', 'startup': 22, 'active': 24, 'recovery': 10, 'dmg': 60, 'hitstun': 26, 'blockstun': 14, 'hitstop': 9, 'stop': 'heavy', 'guard': 'mid', 'box': {'x': 0, 'y': 0, 'w': 1, 'h': 1}, 'push': 3, 'invuln': [0, 10], 'cost': 0, 'level': 2, 'onlyIf': 'parkourNever',
                     'moveSelf': {'vx': 11.5, 'frames': 100, 'at': 22, 'stopAtEnd': True}, 'wallRebound': {'from': 22, 'frames': 120}, 'passThrough': {'from': 22, 'to': 105},
                     'multi': [
                         {'at': 0, 'len': 24, 'dmg': 60, 'hitstun': 26, 'blockstun': 14, 'hitstop': 9, 'stop': 'heavy', 'guard': 'mid', 'box': {'x': 4, 'y': 14, 'w': 86, 'h': 74}, 'push': 3, 'onlyIf': False, 'unless': 'wallRebound', 'cue': 'expL'},
                         {'at': 0, 'len': 85, 'dmg': 75, 'hitstun': 36, 'blockstun': 22, 'hitstop': 12, 'stop': 'heavy', 'guard': 'mid', 'box': {'x': 4, 'y': 12, 'w': 88, 'h': 78}, 'push': 6, 'launch': {'x': 5.0, 'y': 8.6}, 'onlyIf': 'wallRebound', 'afterRebound': True, 'cue': 'expH'},
                     ],
                     'gatling': [], 'specialCancel': False, 'superCancel': False, 'meter': Z, 'anim': 'SP2'}
moves['SP3'] = {'name': 'UNDYING FLAME', 'cmd': 'SUPER + H', 'note': 'Level 3 cinematic finisher. Starts only if the opening strike connects. 300 damage, knockdown, detonates burn. In PHOENIX this becomes UNDYING PHOENIX (420).', 'style': 'super3', 'cancelWin': 8, 'stance': 'stand', 'startup': 8, 'active': 4, 'recovery': 30, 'dmg': 60, 'hitstun': 30, 'blockstun': 22, 'hitstop': 14, 'stop': 'super', 'guard': 'mid', 'box': {'x': 10, 'y': 20, 'w': 86, 'h': 84}, 'push': 0, 'invuln': [0, 16], 'cost': 0, 'level': 3, 'cinematicOnHit': True, 'cinematicNoDamage': True, 'cinematicVariant': 'mokou-sp3', 'gatling': [], 'specialCancel': False, 'superCancel': False, 'meter': Z, 'anim': 'SP3'}
moves['SP3_PHOENIX'] = {'name': 'UNDYING PHOENIX', 'cmd': 'SUPER + H (PHOENIX)', 'note': 'Level 3 cinematic finisher in PHOENIX. 420 damage (the +20 percent is already included). Knockdown, detonates burn.', 'style': 'super3', 'cancelWin': 8, 'stance': 'stand', 'startup': 8, 'active': 4, 'recovery': 30, 'dmg': 60, 'hitstun': 30, 'blockstun': 22, 'hitstop': 14, 'stop': 'super', 'guard': 'mid', 'box': {'x': 10, 'y': 20, 'w': 90, 'h': 88}, 'push': 0, 'invuln': [0, 16], 'cost': 0, 'level': 3, 'cinematicOnHit': True, 'cinematicNoDamage': True, 'cinematicVariant': 'mokou-sp3-phoenix', 'gatling': [], 'specialCancel': False, 'superCancel': False, 'meter': Z, 'anim': 'SP3_PHOENIX'}

# flow variants
moves['2M@slide'] = {'name': 'SLIDE KICK', 'note': 'PK_SLIDE flow variant of 2M. Low sliding kick, knockdown.', 'style': 'low', 'stance': 'crouch', 'startup': 8, 'active': 4, 'recovery': 18, 'dmg': 52, 'hitstun': 24, 'blockstun': 16, 'hitstop': 9, 'stop': 'medium', 'guard': 'low', 'push': 3.2, 'knockdown': True, 'moveSelf': {'vx': 3.4, 'frames': 6, 'stopAtEnd': True}, 'box': {'x': 10, 'y': 0, 'w': 58, 'h': 26}, 'chain': [], 'gatling': [], 'specialCancel': True, 'superCancel': True, 'cancelWin': 12, 'meter': {'hit': 16, 'block': 8, 'whiff': 4}, 'anim': '2M@slide'}
moves['5H@slide'] = {'name': 'RISING HEEL', 'note': 'PK_SLIDE flow variant of 5H. Rising heel kick, launcher.', 'style': 'kick', 'stance': 'stand', 'startup': 9, 'active': 4, 'recovery': 14, 'dmg': 72, 'hitstun': 26, 'blockstun': 16, 'hitstop': 10, 'stop': 'launcher', 'guard': 'mid', 'push': 1.4, 'launch': {'x': 1.8, 'y': 12.0}, 'box': {'x': 10, 'y': 30, 'w': 50, 'h': 86}, 'jumpCancel': True, 'chain': [], 'gatling': [], 'specialCancel': True, 'superCancel': True, 'cancelWin': 10, 'meter': {'hit': 18, 'block': 9, 'whiff': 4}, 'anim': '5H@slide'}
moves['5L@tunnel'] = {'name': 'REAR JAB', 'note': 'PK_TUNNEL flow variant of 5L. Turns to face the foe behind her.', 'style': 'punch', 'stance': 'stand', 'startup': 4, 'active': 2, 'recovery': 7, 'dmg': 26, 'hitstun': 15, 'blockstun': 11, 'hitstop': 6, 'guard': 'mid', 'push': 2, 'box': {'x': 14, 'y': 60, 'w': 36, 'h': 20}, 'faceOpp': True, 'chain': ['2L'], 'gatling': ['5M', '2M', '5H', '2H'], 'specialCancel': True, 'superCancel': True, 'cancelWin': 14, 'meter': {'hit': 12, 'block': 6, 'whiff': 3}, 'anim': '5L@tunnel'}
moves['2L@tunnel'] = {'name': 'REAR LOW', 'note': 'PK_TUNNEL flow variant of 2L. Low poke facing the foe behind her.', 'style': 'low', 'stance': 'crouch', 'startup': 4, 'active': 2, 'recovery': 7, 'dmg': 22, 'hitstun': 14, 'blockstun': 10, 'hitstop': 6, 'guard': 'low', 'push': 1.8, 'box': {'x': 12, 'y': 6, 'w': 34, 'h': 18}, 'faceOpp': True, 'chain': ['5L', '5M'], 'gatling': ['2M', '5M', '2H'], 'specialCancel': True, 'superCancel': True, 'cancelWin': 14, 'meter': {'hit': 11, 'block': 5, 'whiff': 3}, 'anim': '2L@tunnel'}
moves['5M@tunnel'] = {'name': 'REAR STEP STRAIGHT', 'note': 'PK_TUNNEL flow variant of 5M. Steps into a straight punch facing the foe behind her.', 'style': 'punchHeavy', 'stance': 'stand', 'startup': 6, 'active': 3, 'recovery': 11, 'dmg': 44, 'hitstun': 18, 'blockstun': 13, 'hitstop': 7, 'guard': 'mid', 'push': 3, 'step': {'vx': 2.0, 'frames': 4}, 'box': {'x': 14, 'y': 56, 'w': 46, 'h': 22}, 'faceOpp': True, 'chain': ['2M'], 'gatling': ['5H', '2H'], 'specialCancel': True, 'superCancel': True, 'cancelWin': 13, 'meter': {'hit': 14, 'block': 7, 'whiff': 3}, 'anim': '5M@tunnel'}

# parkour moves
def pk(name, cmd, note, **kw):
    d = {'name': name, 'cmd': cmd, 'note': note, 'style': 'kick', 'dmg': 0, 'hitstun': 0, 'blockstun': 0, 'hitstop': 0, 'guard': 'mid', 'push': 0, 'box': {'x': 0, 'y': 0, 'w': 1, 'h': 1}, 'meter': Z, 'gatling': [], 'chain': [], 'specialCancel': False, 'superCancel': False, 'cancelWin': 0}
    d.update(kw)
    return d

moves['PK_HOP'] = pk('FLARE HOP', 'D (NEUTRAL)', 'Quick 20-frame short hop, 50 px. Faster than a jump, no invulnerability. Opens air moves and the air flow list.', stance='stand', startup=2, active=1, recovery=11, grav=1.0, hop={'vy': 9.2, 'vx': 0}, anim='PK_HOP', parkour={'air': False, 'budget': False, 'flowAt': 4})
moves['PK_SLIDE'] = pk('CINDER SLIDE', 'FORWARD + D', '24-frame slide, 120 px. Hurtbox height x0.5 on frames 4-18: passes under high attacks and head-height shots, not lows. No hitbox. Flow: 2M SLIDE KICK, 5H RISING HEEL, 623S, PK_SPRING, 214S.', stance='crouch', startup=3, active=2, recovery=19, moveSelf={'vx': 10.8, 'frames': 19, 'stopAtEnd': True}, hurtScale={'height': 0.5, 'from': 4, 'to': 18}, anim='PK_SLIDE', parkour={'air': False, 'budget': False, 'flowAt': 18})
moves['PK_TUNNEL'] = pk('TUNNEL ROLL', 'DOWN + D', '28-frame roll through the foe. Ignores the pushbox on frames 6-20, hurtbox height x0.6 on frames 4-24, ends behind the foe and turns to face her. No invulnerability. Flow: 5L, 2L, 5M (rear variants).', stance='crouch', startup=4, active=2, recovery=22, moveSelf={'vx': 8.6, 'frames': 22, 'stopAtEnd': True}, passThrough={'from': 6, 'to': 20}, hurtScale={'height': 0.6, 'from': 4, 'to': 24}, autoFace=True, anim='PK_TUNNEL', parkour={'air': False, 'budget': False, 'flowAt': 20})
moves['PK_SPRING'] = pk('RISING SPRING', 'UP + D', 'High flipping leap: 36 frames of rise, 190 px apex, carries the held direction over a standing foe. Fully vulnerable: a good anti-air beats it.', stance='stand', startup=2, active=2, recovery=32, grav=0.35, hop={'vy': 10.6, 'vx': 4.2, 'faceFacing': True}, anim='PK_SPRING', parkour={'air': False, 'budget': False, 'flowAt': 6})
moves['PK_AIRFLIP'] = pk('AIR FLIP', 'D (AIR)', 'Zeroes horizontal speed for 12 frames, then sets a new vx from the held direction and adds a small hop. Once per air time. Also the flow follow-up from PK_VAULT (refunded once per combo).', stance='air', startup=12, active=1, recovery=7, grav=0.5, flipAt=12, flipVx=4.4, flipVy=5.6, anim='PK_AIRFLIP', parkour={'air': True, 'budget': True, 'airFlip': True, 'flowAt': 12})
moves['PK_VAULT'] = {'name': 'HEAD VAULT', 'cmd': 'D (OVER FOE)', 'note': 'Vault off the foe when her head is 40 px under your feet and 26 px across: 3 startup, 2 active, 6 recovery, 14 dmg, hits high. On hit or block she bounces up (vy 9) and gets one AIR FLIP back per combo. A whiff flies over the foe.', 'style': 'airKick', 'stance': 'air', 'startup': 3, 'active': 2, 'recovery': 6, 'dmg': 14, 'hitstun': 22, 'blockstun': 14, 'hitstop': 6, 'stop': 'light', 'guard': 'high', 'box': {'x': 8, 'y': -24, 'w': 46, 'h': 40}, 'push': 0.6, 'chain': [], 'gatling': [], 'specialCancel': False, 'superCancel': False, 'cancelWin': 8, 'meter': {'hit': 8, 'block': 4, 'whiff': 0}, 'anim': 'PK_VAULT', 'launch': {'x': 0.8, 'y': 11.5}, 'parkour': {'air': True, 'budget': True, 'vault': {'reachX': 26, 'drop': 40}, 'flowOn': 'connect', 'bounce': {'vy': 9, 'vx': 1.0}, 'refundAirFlip': True, 'crossWhiff': {'vx': 4.6, 'vy': 1.2}}}
moves['PK_WALLKICK'] = pk('WALL KICK', 'D (CLING)', 'Diagonal launch toward the foe from the wall: vx 6.5, vy 9, 16 frames. No damage, no invulnerability.', stance='air', startup=4, active=6, recovery=6, grav=0.75, hop={'vy': 9, 'vx': 6.5, 'towardOpp': True}, anim='PK_WALLKICK', parkour={'air': True, 'budget': True, 'wall': True, 'flowAt': 6})
moves['PK_WALLRUN'] = pk('WALL RUN', 'UP + D (CLING)', 'Runs 60 px up the wall in 24 frames, then flips off into a high arc (220 px apex) toward the foe. Fully vulnerable. Leaves a burning line on the wall for the round.', stance='air', startup=24, active=1, recovery=29, grav=0.7, wallRun={'frames': 24, 'up': 60, 'off': {'vx': 3.8, 'vy': 16.1}}, anim='PK_WALLRUN', parkour={'air': True, 'budget': True, 'wall': True, 'flowAt': 24})
moves['PK_DIVE_L'] = {'name': 'WALL POKE', 'cmd': 'L (CLING)', 'note': 'Diagonal poke off the wall: 28 dmg, 4 startup, 4 active, 12 recovery. Leaves the wall.', 'style': 'airKick', 'stance': 'air', 'startup': 4, 'active': 4, 'recovery': 12, 'dmg': 28, 'hitstun': 22, 'blockstun': 14, 'hitstop': 7, 'stop': 'medium', 'guard': 'high', 'box': {'x': 6, 'y': 4, 'w': 58, 'h': 42}, 'push': 2.2, 'chain': [], 'gatling': [], 'specialCancel': False, 'superCancel': False, 'cancelWin': 8, 'meter': {'hit': 14, 'block': 7, 'whiff': 4}, 'grav': 0.75, 'hop': {'vy': 2.4, 'vx': 4.4, 'towardOpp': True}, 'anim': 'PK_DIVE_L', 'parkour': {'air': True, 'budget': False, 'wall': True, 'flowAt': 6}}
moves['PK_DIVE_H'] = {'name': 'PLUNGING FLAME KICK', 'cmd': 'H (CLING)', 'note': 'Plunging fire kick off the wall: 70 dmg, burn 1, knockdown. Dives until landing.', 'style': 'dive', 'stance': 'air', 'startup': 8, 'active': 8, 'recovery': 14, 'dmg': 70, 'hitstun': 26, 'blockstun': 16, 'hitstop': 10, 'stop': 'heavy', 'guard': 'high', 'box': {'x': 2, 'y': 0, 'w': 56, 'h': 56}, 'push': 3.2, 'chain': [], 'gatling': [], 'specialCancel': False, 'superCancel': False, 'cancelWin': 8, 'meter': {'hit': 18, 'block': 9, 'whiff': 4}, 'knockdown': True, 'status': ['burn', 1], 'dive': True, 'diveVx': 5.0, 'landRecovery': 12, 'airStall': {'riseFrames': 0, 'hangFrames': 2, 'diveVy': 10.5, 'diveVx': 5.0}, 'faceOpp': True, 'specialCancel': True, 'superCancel': True, 'cancelWin': 12, 'anim': 'PK_DIVE_H', 'parkour': {'air': True, 'budget': False, 'wall': True, 'flowAt': 8}}

os.makedirs(D, exist_ok=True)
with open(os.path.join(D, 'character.json'), 'w') as f:
    json.dump(pack, f, indent=1, ensure_ascii=False)
idx = json.load(open('characters/index.json'))
if 'mokou' not in idx['characters']:
    idx['characters'].append('mokou')
with open('characters/index.json', 'w') as f:
    json.dump(idx, f, indent=2)
    f.write('\n')
print('moves', len(moves), 'sources', len(sources))
