"""把真實錄音烘成遊戲音效：assets/sfx/<鍵>.mp3＋manifest.json。
  python3 tools/fetch_sfx.py            先下載素材（CC0／公有領域）
  python3 tools/gen_sfx.py [鍵…] [--only guns|sfx|loops|music]   不帶參數＝全部重烘
每個 mp3 是一條「聲片」：開頭一個同步脈衝，之後依序放各變體。瀏覽器對 mp3 編碼延遲的處理不一致，
執行期先找脈衝再換算位移，所以每一段都從音頭開始，不會有 25–50 ms 的空白。
聲片段名：n 近距、f 遠距、t 連射收尾的餘響、a 起火、L 循環、F 遠距循環、r 收束。"""
import sys, json, hashlib, subprocess, pathlib, zlib, multiprocessing as mp
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from sfx_dsp import *
OUT = pathlib.Path(__file__).resolve().parents[1]/'assets'/'sfx'
SSE, RED, GOLD = 'usc/SSE_Library_', 'usc/Red_Library_', 'usc/GOLD_TAPE_'

# ───────── 素材表：名稱 → (檔案, 要用第幾發)。發數以 onsets() 由左到右編號 ─────────
F = 'firearm/'
GUNS = {   # 現代 96 kHz 單發：爆音、槍口風壓、槍機
 'ak': ('AK-47_C_28P', 4), 'aks': ('AK-47_C_31P', 2), 'ar': ('AR-15_D_32P', 2), 'arb': ('AR-15_D_24P', 1), 'sks': ('SKS_U_14P', 5), 'sksb': ('SKS_U_19P', 3), 'mosin': ('Mosin_Nagant_M_21P', 4), 'mosinb': ('Mosin_Nagant_M_26P', 3), 'tikka': ('Tikka_W_24P', 2), 'savage': ('Savage_10_.300_Blackout_T_27P', 2), 'savb': ('Savage_10_.300_Blackout_T_17P', 2),
 'arisaka': ('Arisaka_E_18P', 2), 'marlin': ('Marlin_336_I_17P', 2), 'marlinb': ('Marlin_336_I_22P', 2), 'm12': ('Model_12_K_17P', 2), 'm12b': ('Model_12_K_22P', 2), 'moss': ('Mossberg_N_26P', 3), 'mossb': ('Mossberg_N_30P', 2), 'nova': ('Nova_O_17P', 2), 'novab': ('Nova_O_21P', 2), 'ppsh': ('PPSh_P_30P', 5), 'cg': ('Carl_Gustav_M45_G_33P', 2),
}
BIG = {    # 火砲、迫擊砲、火箭筒、爆炸：(檔案, 切段起點秒…)。起點由 ana 量出，人工挑過
 '37mm': (GOLD+'33_Explosions_and_War/G33-02_37mm_Anti-Tank_Gun.flac', None), 'biggun': (GOLD+'33_Explosions_and_War/G33-05-Large_Gun_Firing.flac', None), 'burst': (GOLD+'33_Explosions_and_War/G33-15-Five_Loud_Bursts.flac', None), 'echo': (GOLD+'33_Explosions_and_War/G33-17-Loud_Burst_with_Echo.flac', None),
 'short': (GOLD+'33_Explosions_and_War/G33-30-Blasts_with_Short_Decay.flac', None), 'bazg': (GOLD+'33_Explosions_and_War/G33-25-Bazooka.flac', None), 'mortg': (GOLD+'33_Explosions_and_War/G33-29-Mortar_Gun.flac', None), 'boomgun': (GOLD+'33_Explosions_and_War/G33-19-Booming_Gun_and_Debris.flac', None), 'gren': (GOLD+'33_Explosions_and_War/G33-03-Grenades_Exploding.flac', None), 'expmet': (GOLD+'33_Explosions_and_War/G33-16-Explosion_with_Metallic_Debris.flac', None),
 'baz': (SSE+'GUNS/GUNArtl_Bazooka_shooting.flac', None), 'baz1': (SSE+'GUNS/GUNArtl_Bazooka_shot.flac', None), 'mort': (SSE+'GUNS/GUNArtl_Mortar_fire.flac', None), 'mortl': (SSE+'GUNS/GUNArtl_Mortar_Fire_long_reverb.flac', None), '6in': (SSE+'GUNS/GUNCano_6_inch_navel_cannon_fired_up_close.flac', None), '8in': (SSE+'GUNS/GUNCano_8_inch_navel_cannon_fired_with_shell_whines.flac', None), '8gun': (SSE+'GUNS/GUNCano_8_gun_cannon.flac', None), 'cannon': (SSE+'GUNS/GUNCano_Cannon_shot.flac', None), 'canrev': (SSE+'GUNS/GUNCano_Big_cannon_with_reverb.flac', None), 'eleph': (SSE+'GUNS/GUNRif_Elephant_gun_being_shot_by_British_soldiers.flac', None), 'nps': ('nps/nri-cannon.mp3', None),
 'sgbig': (SSE+'GUNS/GUNShotg_Gun_Shot_very_big.flac', None), 'sgold': (GOLD+'35_Gun_Shots/G35-03-Shotgun_Blasts.flac', None), 'boomsg': (RED+'Guns_Misc/R11-57-Shotgun_Blast.flac', None), 'rifboom': (GOLD+'35_Gun_Shots/G35-14-Booming_Rifle_Blasts.flac', None), 'expl35': (GOLD+'35_Gun_Shots/G35-15-Explosive_Blasts.flac', None), 'mg1': (RED+'Guns_Machine/R12-06-Machine_Gun_Single_Shots.flac', None), 'flare': (SSE+'GUNS/GUNMisc-FLARE_Flare_gun_fires.flac', None), 'tear': (SSE+'GUNS/GUNMisc-TEAR_GAS_Tear_gas_gun.flac', None),
 'heavy': (SSE+'EXPLOSIONS/EXPLReal_Heavy_explosion_with_reverberation.flac', None), 'heavy2': (SSE+'EXPLOSIONS/EXPLReal_Heavy_explosions_2_takes.flac', None), 'sharp': (SSE+'EXPLOSIONS/EXPLReal_Heavy_sharp_explosion_with_reverb.flac', None), 'single1': (SSE+'EXPLOSIONS/EXPLReal_Single_heavy_explosions_1.flac', None), 'single2': (SSE+'EXPLOSIONS/EXPLReal_Single_heavy_explosions_2.flac', None), 'dyn': (SSE+'EXPLOSIONS/EXPLReal_Dynamite_explosion.flac', None), 'expgood': (SSE+'EXPLOSIONS/EXPLReal_Explosion_good.flac', None), 'expdeb': (SSE+'EXPLOSIONS/EXPLReal_Explosion_with_falling_debris.flac', None), 'grenade': (SSE+'EXPLOSIONS/EXPLReal_Grenade_explodes.flac', None), 'napalm': (SSE+'EXPLOSIONS/EXPLReal_Napalm_bomb_explosion.flac', None), 'medium': (SSE+'EXPLOSIONS/EXPLReal_Single_explosion_medium_with_reverb.flac', None), 'land': (SSE+'EXPLOSIONS/EXPLReal_Land_explosion.flac', None), 'shell': (SSE+'EXPLOSIONS/EXPLReal_Explosion_bomb_or_shell.flac', None),
 'crisp': (RED+'Explosions/R30-06-Big_Crisp_Explosions.flac', None), 'bigdeb': (RED+'Explosions/R30-07-Big_Explosions_Some_Debris.flac', None), 'huge': (RED+'Explosions/R09-52-Huge_Explosion_with_Long_Decay.flac', None), 'huge2': (RED+'Explosions/R09-53-Huge_Explosion.flac', None), 'boomblast': (RED+'Explosions/R09-47-Booming_Blast.flac', None), 'glassmet': (RED+'Explosions/R29-33-Large_Explosion_with_Metal_and_Glass_Debris.flac', None), 'zap': (SSE+'ELECTRICITY/ELECZap_Machine_made_electrical_lightning_explosions.flac', None),
}
MET = {    # 金屬、機構
 'anvil': SSE+'METAL/METLImpt_Shooting_gallery_or_anvil.flac', 'smith': SSE+'METAL/METLImpt_Blacksmith_hitting_anvil_with_hammer_two.flac', 'target': SSE+'BULLETS/BLLTImpt_Shooting_gallery_hitting_metal_targets.flac', 'hits': SSE+'METAL/METLImpt_Metal_hits_against_metal_foley.flac', 'barrel': SSE+'METAL/METLImpt_Metal_barrel_being_hit_with_wooden_hammer_.flac', 'crash': SSE+'METAL/METLCrsh_Large_hard_metal_crash_optical.flac', 'stone': SSE+'METAL/METLCrsh_Heavy_metal_objets_crashing_on_stone_floor_.flac', 'sweet': SSE+'METAL/METLImpt_Car_crash_metal_sweetener.flac', 'fall': SSE+'METAL/METLImpt_Metal_objects_hitting_and_fall.flac', 'girder': SSE+'METAL/METLMvmt-GIRDERS_Steel_girders_wrench_and_tear_creaking_metal.flac',
 'thump': RED+'Metal/R16-35-Metal_Thump.flac', 'ring': RED+'Metal/R16-31-Metal_Clank_and_Ring.flac', 'clanks': RED+'Metal/R08-55-Metal_Clanks.flac', 'hollow': RED+'Metal/R15-07-Metal_Clangs_and_Hollow_Hits.flac', 'pipe': RED+'Metal/R16-34-Banging_Metal_Pipe.flac', 'clang': RED+'Metal/R15-05-Clanging_Metal.flac', 'small': RED+'Metal/R27-39-Metal_Clanks_and_Hits.flac', 'ratchet': RED+'Tools/R18-01-Large_Ratchet_Turn_and_Spin.flac', 'chain': SSE+'CHAINS/CHAINMvmt_Rattling_chains_or_spurs_high_metal_clinks.flac', 'box': SSE+'DOORS/DOORSlid_Sliding_boxcar_door_could_be_any_sliding.flac', 'jail': SSE+'DOORS/DOORPrisn_Jail_door_squeak_could_be_other_large_door.flac',
 'bolt': SSE+'GUNS/GUNMech_Cocking_bolt_action_rifle_indoors.flac', 'cock': RED+'Guns_Misc/R12-24-Rifle_Cocking_Close.flac', 'cocks': RED+'Guns_Misc/R12-26-Guns_Cocking.flac', 'dry': SSE+'GUNS/GUNMech_Cock_and_fire_empty_rifle_many_takes.flac', 'clip': SSE+'GUNS/GUNMech_Loading_a_clip_into_a_rifle.flac', 'pump': SSE+'GUNS/GUNMech_Loading_shotgun_indoors.flac', 'click': SSE+'MECHANICAL/MECHClik_Metal_clicks_several_takes.flac', 'shells': SSE+'BULLETS/BLLTShel_Ejecting_shells_from_357_magnum_pistol.flac', 'load': SSE+'BULLETS/BLLTShel_Loading_cartridges_into_a_rifle.flac',
 'rico': SSE+'BULLETS/BLLTRico_Rifle_ricochets.flac', 'ricom': SSE+'BULLETS/BLLTRico_Machine_gun_ricochets.flac', '50hit': SSE+'BULLETS/BLLTImpt_50_cal_Browning_machine_gun_bullet_impacts.flac', 'rock': SSE+'ROCKS/ROCKCrsh_Heavy_stone_falling_onto_stone.flac', 'ice': SSE+'ICE/ICECrsh_Cement_slab_falling_onto_ice_ice_crash_.flac', 'ice2': SSE+'ICE/ICECrsh_Dropping_large_piece_of_ice_onto_cement_.flac', 'drum': RED+'Sci-Fi/R29-58-Huge_Drum_or_Fantasy_Footsteps..flac',
}
STR = {    # 連續聲
 'flame': SSE+'FIRE/FIREBrst_Flame_thrower.flac', 'gas': SSE+'FIRE/FIREGas_Igniting_gas_jets_trike_and_gas_flame.flac', 'rumble': SSE+'FIRE/FIREBurn_Fire_burning_with_rumble_without_crackle.flac', 'crackle': SSE+'FIRE/FIREBurn_Heavy_fire_crackle.flac', 'whoosh': SSE+'FIRE/FIREWhsh_Flare_whoosh.flac', 'fuse': SSE+'FIRE/FIRESizz_Fire_bomb_lights_and_hisses_fuse.flac', 'torch': RED+'Air_Industry/R30-13-Lighting_Gas_Torch_and_Rising_Hiss.flac', 'steady': RED+'Fire/R09-57-Steady_Fire_and_Whoosh.flac', 'furnace': RED+'Fire/R09-60-Furnace_Flame.flac', 'swing': RED+'Fire/R27-33-Torch_Pulled_Back_and_Forth.flac',
 'srocket': SSE+'AIRCRAFT/AERORckt_Small_rocket_launch.flac', 'mrocket': SSE+'AIRCRAFT/AERORckt_Multiple_rocket_takeoffs_amazing_distortion_.flac', 'v2': SSE+'AIRCRAFT/AERORckt_V2_rocket_fires.flac', 'atlas': SSE+'AIRCRAFT/AERORckt_Atlas_missile_launch.flac', 'sls': 'nasa/Artemis_II_Live_Launch_Coverage_-_Pad_Camera_Site_4_KSC-20260401-AU-LMM01-0001-Artemis_II_Live_Launch_Coverage_Pad_Camera_Site_4_.wav', 'jet': RED+'Aircraft_Jets/R02-42-Jet_Start_Up.flac',
 'co2': SSE+'AIR/AIRBrst_Carbon_dioxide_fire_extinguisher_long_blast.flac', 'co2b': SSE+'AIR/AIRBrst_Carbon_dioxide_fire_extinguisher.flac', 'steam': SSE+'AIR/AIRBrst_Steam_or_fire_extinguisher_blasts.flac', 'nozzle': SSE+'AIR/AIRHiss_Air_nozzle_spraying_this_way_and_that.flac', 'press': RED+'Air_Industry/R17-01-Pressurized_Air.flac', 'air': RED+'Air_Industry/R28-07-Big_Blasts_of_Air.flac',
 'arc': SSE+'ELECTRICITY/ELECArc_Electrical_arcing_and_sparking.flac', 'arcs': SSE+'ELECTRICITY/ELECArc_Electrical_arcs_arcing_metal_vibration_squeals.flac', 'spark': SSE+'ELECTRICITY/ELECSprk_Huge_hissing_electric_sparks_nearby.flac', 'hum': SSE+'ELECTRICITY/ELECSprk_Loud_electrical_effect_sparks_and_hum.flac', 'tesla': SSE+'ELECTRICITY/ELECSprk_Tesla_coil_sparking_and_humming.flac', 'coil': SSE+'ELECTRICITY/ELECBuzz_Tesla_coil_hum.flac', 'giant': GOLD+'32_Electricity/G32-01-Giant_Electrical_Discharge.flac',
 'servo': SSE+'MOTORS/MOTRSrvo_Spaceship_servo_motors_from_2010.flac', 'turbine': SSE+'MOTORS/MOTRTurb_Engine_room_high_whine_from_turbines.flac', 'gen': SSE+'MACHINES/MACHInd_Generator_building.flac', 'genup': SSE+'MOTORS/MOTRComb_Large_industrial_generator_starting_up.flac', 'pound': SSE+'MACHINES/MACHInd_Metallic_pounding_in_factory.flac', 'rivet': SSE+'MACHINES/MACHCnst_Power_riveting_on_steel_building.flac', 'garage': SSE+'DOORS/DOORElec_Electric_garage_door_motor_open_close.flac', 'vari': RED+'Machines_2/R21-36-Vari-Speed_Motor.flac', 'tram': RED+'Machines_2/R29-15-Huge_Industrial_Machine_or_Tram.flac', 'crusher': SSE+'METAL/METLMisc-CAR_CRUSHER_Car_body_crushed_by_machine_leaks_and_moans.flac',
 'wind': RED+'Nature_Wind/R22-11-Blustery_Wind_Loop.flac', 'winter': RED+'Nature_Wind/R27-28-Big_Cold_Winter_Wind.flac', 'raid': SSE+'ALARMS/ALRMSirn_Single_air_raid_siren.flac',
}
STR['girder'] = MET['girder']
@functools.lru_cache(None)
def _gun(n):
    f, k = GUNS[n]; x, r = hi(F+f+'.wav'); on = [o for o in onsets(x, 1.5*r, .35)][:k]; out = []
    for i, o in enumerate(on): e = min(len(x), o+int(3.2*SR*r), (on[i+1]-2000) if i+1 < len(on) else len(x)); s = align(x[max(0, o-600):e], .0008, .08); out.append(s/np.abs(s).max())
    return out, r
def gun(n, i=0, p=1.): (L, r) = _gun(n); return rate(L[i % len(L)], p*r)
@functools.lru_cache(None)
def _big(n):
    """老錄音的起音慢，爆峰常在 0.1–0.8 秒後；切到峰前 12 ms，才能和槍口爆音同時到"""
    out = []
    for x in blasts(BIG[n][0]): k = int(rms(x, .02).argmax()); x = x[max(0, k-S(.012)):] if k > S(.045) else x; out.append(norm(fade(x, .004 if k > S(.045) else 0, .1)))
    m = max(len(x) for x in out); return [x for x in out if len(x) > min(m*.4, S(1.2))]
def big(n, i=0, p=1.): L = _big(n); return rate(L[i % len(L)], p)
@functools.lru_cache(None)
def _met(n):
    L = shots(MET[n], 0, 1.6, .16, .2, .6); return [s for s in L if len(s) > S(.09)] or L
def met(n, i=0, p=1.): L = _met(n); return rate(L[i % len(L)], p)
def strm(n, t0, t1, p=1.): x = load(STR[n]); return norm(rate(cut(x, t0, t1), p))
def low(i, p=1.): return eq(big('burst', i % 5, p), hp=28, lp=95, o=4)   # 真實重砲的 35–90 Hz

def under(x, ratio, i=0, p=1., k=.28, hold=.03):
    """把 40–80 Hz 補到總能量的 ratio：低頻來自真實重砲錄音，只有不夠力時才混一點正弦"""
    s = pad(decay(low(i, p), k, hold), len(x)); s += .35*np.abs(s).max()*pad(sweep(95*p, 46*p, min(k*4, len(x)/SR), k), len(x)); o = eq(x, hp=55 if ratio < .2 else 42, o=2); e = band(s); tot = band(o, 20, 20000)-band(o); need = max(0, ratio*tot/(1-ratio)-band(o)); return o+s*np.sqrt(need/(e+1e-12))
def far(x, size, seed=1, ln=0):
    """遠距版：高頻被空氣吃掉、音頭變鈍、先直達再從遠牆彈回"""
    lp = {'L': 1500, 'M': 1250, 'H': 1000}[size]; y = eq(x, lp=lp, hp=45, o=1.6); a = S(.006); y[:a] *= np.linspace(.1, 1, a)**.7; w = {'L': 1.0, 'M': 1.4, 'H': 2.0}[size]
    y = verb(pad(y, len(y)+S(.3)), w, .22+.14*w, lp*.9, -3, .03, seed, ((.11, 4), (.19, 1), (.34, 0), (.52, -4))); return fade(pad(y, S(ln or w*1.25)), out=.35)

# ───────── 合成層：只當點綴，永遠疊在真實錄音下面 ─────────
def zapf(f0, f1, ln, k, ratio=1.51, depth=3, am=0): t = np.arange(S(ln))/SR; f = f1+(f0-f1)*np.exp(-t/.03); p = 2*np.pi*np.cumsum(f)/SR; y = np.sin(p+depth*np.exp(-t/.05)*np.sin(p*ratio))*np.exp(-t/k); return y*(.5+.5*np.sin(2*np.pi*am*t)) if am else y
def tone(f, ln, parts=((1, 1), (1.006, .8), (2.01, .3), (3.02, .15)), am=0, depth=.4): t = np.arange(S(ln))/SR; y = sum(v*np.sin(2*np.pi*f*r*t+r*3) for r, v in parts); return norm(y*(1-depth+depth*np.sin(2*np.pi*am*t)) if am else y)
def rise(x): return x[::-1].copy()

# ───────── 武器配方 ─────────
JIT = [1, .972, 1.026, .988, 1.013]; TILT = [0, 1.2, -1.2, .6]
LFR = {'L': .035, 'M': .10, 'H': .24}; LOUD = {'L': -11.5, 'M': -10.5, 'H': -9.5}
def shape(x, v, tone=()): return eq(x, [(60, 0), (300, -TILT[v % 4]*.6), (1500, 0), (6000, TILT[v % 4]), (16000, TILT[v % 4])] if not tone else [(a, b+(TILT[v % 4] if a > 3000 else 0)) for a, b in tone])
class Gun:
    """guns/bigs=[(素材, 變調, dB, 衰減秒)…]；fx=額外層(v)→[(波形, dB, 延遲)]；ln 長度；lf 低頻倍率；auto 連射（短音＋收尾餘響）"""
    def __init__(s, size, ln, guns, bigs=(), fx=None, tone=(), sub=(1., .2), lf=1., auto=0, n=3, sat=1.6): s.__dict__.update(size=size, ln=ln, guns=guns, bigs=bigs, fx=fx, tone=tone, sub=sub, lf=lf, auto=auto, n=n, sat=sat)
    def raw(s, v, ln):
        L = [(decay(gun(n, v+(j > 0), p*JIT[v % 5]), k, .012), g, 0) for j, (n, p, g, k) in enumerate(s.guns)]+[(decay(eq(big(n, v, p*JIT[(v+2) % 5]), hp=60), k, .02), g, .0012) for n, p, g, k in s.bigs]+list(s.fx(v) if s.fx else ())
        if s.guns[0][1] < 1: L.append((decay(eq(gun(s.guns[0][0], v, 1.05*JIT[(v+1) % 5]), hp=2300, o=2), .035 if s.size == 'M' else .05, .008), {'M': -5, 'H': -1}.get(s.size, -9), 0))   # 原速爆音：口徑降調後高頻會悶，把槍口的「啪」補回來
        x = mix(ln, *L); return globals()['sat'](norm(shape(x, v, s.tone)), s.sat)
    def one(s, v): x = s.raw(v, s.ln); x = under(x, min(.6, LFR[s.size]*s.lf), v, *s.sub); return level(fade(align(x, .0006), out=min(.12, s.ln*.3)), LOUD[s.size])
    def bake(s):
        N = [s.one(v) for v in range(s.n)]; o = {'n': N, 'f': [level(far(x, s.size, 5+i), LOUD[s.size]-5) for i, x in enumerate(N[:2 if s.auto else 1])]}
        if s.auto:   # 連射停下來那一刻的餘響：同一把槍的長版本去掉音頭
            x = s.raw(1, s.auto)[S(.05):]; w = verb(eq(x, lp=5200, hp=70, o=1), .9, .3, 3200, -5, .02, 9, ((.09, 3), (.17, 0))); o['t'] = [level(fade(pad(w, S(s.auto)), .006, s.auto*.5), LOUD[s.size]-11)]
        return o
class Jet:
    """持續型（火焰、光束、冷凍）：base(ln)→真實錄音長段；起火、循環、收束都從同一段切"""
    def __init__(s, size, base, ignite, lf=1., ln=2.6, rel=.55, loud=0): s.__dict__.update(size=size, base=base, ignite=ignite, lf=lf, ln=ln, rel=rel, loud=loud)
    def bake(s):
        r = min(.6, LFR[s.size]*s.lf); x = s.base(s.ln+.4+s.rel+.4); m = strm('atlas', 14, 14+len(x)/SR*1.5+.5, 1.5); m = eq(m, hp=44, lp=82, o=4)[:len(x)]; x = eq(x, hp=50); T = band(x, 20, 20000); x = x+m*np.sqrt(max(0, r*T/(1-r)-band(x))/(band(m)+1e-12)); x = norm(x); e = rms(x, .4); x = x/np.maximum(e/e.max(), .35)
        T = LOUD[s.size]-6+s.loud; L = level(loopify(x[:S(s.ln+.4)], .4), T, .7); g = np.abs(L).max()/np.abs(x).max(); R = x[S(s.ln+.4):S(s.ln+.4+s.rel)]; R = level(R*np.exp(-np.arange(len(R))/SR/(s.rel*.3)), T-1, .7); R = fade(R, .004, .1)
        fL = eq(np.tile(L, 3), lp={'L': 1100, 'M': 950, 'H': 800}[s.size], o=1.4)[len(L):2*len(L)]
        return {'a': [level(under(s.ignite(v), r, v, 1, .16), T+2.5) for v in range(2)], 'L': [L], 'r': [R], 'F': [level(fL, T-5, .7)]}

A = lambda x, *a, **k: decay(x, *a, **k)
def flamebase(p, hiss, f=0): return lambda ln: mix(ln, (strm('flame', 13.2, 13.2+ln*p+.2, p), 0), (eq(strm('torch', 34, 34+ln+.2), hp=900), hiss), (eq(strm('rumble', 8, 8+ln*p+.2, p), hp=90), f))
def beambase(f, arc, hum, am=0, crackle=-14): return lambda ln: mix(ln, (eq(strm(arc[0], arc[1], arc[1]+ln*arc[2]+.2, arc[2]), hp=250), 0), (eq(strm('hum', 6, 6+ln*hum+.2, hum), hp=60, lp=1800), -2), (eq(tone(f, ln, am=am), lp=4200, o=1), crackle))
def spark(v, p=1, k=.05): return A(eq(strm('spark', .17+v*.9, .17+v*.9+.5*p, p), hp=700), k)
WEAP = {
 # 速射：自動步槍 → 六管 → 八管重機砲
 'bamboo': Gun('L', .30, [('ar', 1.0, 0, .075), ('ak', 1.12, -7, .05)], [('mg1', 1.5, -12, .05)], auto=1.0, n=4, sub=(1.3, .05)),
 'beads': Gun('M', .28, [('ak', .80, 0, .07), ('sksb', .92, -5, .05)], [('mg1', 1.05, -7, .07)], lambda v: [(A(met('bolt', v, 1.2), .03), -20, .03)], auto=1.2, n=4, sub=(1.15, .06)),
 'tempest': Gun('H', .34, [('mosinb', .58, 0, .09), ('sksb', .70, -4, .06)], [('37mm', .95, -4, .09)], lambda v: [(A(met('bolt', v+2, .85), .04), -20, .035)], auto=1.5, n=4, sub=(1.05, .08), lf=.9),
 # 精準：三連步槍 → 重鎚機砲 → 長管自動砲
 'trio': Gun('L', .42, [('sks', 1.10, 0, .08), ('arb', 1.0, -5, .10)], [('rifboom', 1.35, -14, .10)], tone=[(60, 0), (900, 0), (3500, 3), (9000, 3), (16000, 1)], auto=1.0, n=4, sub=(1.35, .05), lf=.9),
 'hammer': Gun('M', .85, [('mosin', .70, 0, .12), ('marlin', .60, -4, .09)], [('37mm', 1.0, -3, .16)], lambda v: [(A(met('hits', v, .8), .05), -13, .02), (A(met('cock', 0, .9), .06), -19, .14)], sub=(1.1, .10), n=4),
 'pike': Gun('H', 1.7, [('mosinb', .48, 0, .16), ('tikka', .55, -3, .20)], [('6in', 1.05, -3, .42), ('rifboom', .7, -7, .5)], lambda v: [(A(met('jail', v+1, 1.1), .08), -17, .30)], sub=(1., .22)),
 # 霰彈
 'buck': Gun('L', .95, [('novab', 1.0, 0, .16), ('m12b', 1.06, -4, .12)], [('sgold', 1.1, -8, .22)], lambda v: [(A(met('cocks', v, 1.1), .08), -23, .42)], sub=(1.3, .08)),
 'shard': Gun('M', 1.25, [('moss', .78, 0, .17), ('nova', .84, -2, .14)], [('boomsg', .95, -5, .32)], lambda v: [(A(met('pump', v+1, .9), .08), -21, .50)], sub=(1.1, .14)),
 'maw': Gun('H', 1.9, [('m12', .52, 0, .20), ('mossb', .58, -1, .22), ('nova', .47, -3, .2)], [('sgbig', .72, -2, .5), ('burst', 1.0, -5, .45)], sub=(.95, .26), sat=2.1),
 # 線圈：反器材步槍的爆音＋金屬長鳴＋放電
 'stitch': Gun('L', 1.3, [('tikka', .92, 0, .14), ('ppsh', 1.25, -5, .03)], [('eleph', 1.2, -9, .3)], lambda v: [(A(eq(met('anvil', v, 1.7), hp=1500), .22), -13, .004), (spark(v, 1.3, .07), -11, .002)], tone=[(60, 0), (500, -2), (3500, 4), (10000, 4), (16000, 2)], sub=(1.3, .08)),
 'rail': Gun('H', 2.5, [('mosinb', .42, 0, .2), ('savage', .6, -4, .1)], [('8in', .9, -3, .7), ('zap', .9, -7, .5)], lambda v: [(A(met('anvil', v+1, .72), .5), -12, .005), (spark(v, .8, .16), -8, .002), (zapf(2400, 90, 1.2, .16), -17, 0)], sub=(.85, .36), sat=2.2),
 # 火箭：火箭筒發射＋真實火箭點火
 'cracker': Gun('L', .85, [('m12', 1.25, -9, .05)], [('baz', 1.45, 0, .20), ('flare', 1.15, -5, .22)], lambda v: [(A(strm('srocket', .04, 1.7, 1.5), .26, .1), -4, .012)], sub=(1.3, .07)),
 'volley': Gun('M', 1.0, [('moss', .9, -8, .06)], [('bazg', 1.2, 0, .24), ('tear', .9, -6, .12)], lambda v: [(A(strm('srocket', .04, 1.7, 1.15), .32, .14), -3, .010)], sub=(1.15, .12)),
 'bell': Gun('H', 2.3, [('mossb', .5, -3, .16)], [('baz1', .72, 0, .6), ('cannon', .8, -2, .5)], lambda v: [(A(eq(strm('sls', 12+v, 14.2+v, 1.0), hp=120), .6, .35), -6, .03)], sub=(.9, .32), sat=2.),
 # 導彈：點火爆＋噴射尾焰
 'swarm': Gun('L', .70, [('cg', 1.3, -9, .025)], [('tear', 1.7, -1, .10), ('flare', 1.5, -3, .16)], lambda v: [(A(eq(strm('co2', 1.2+v*.3, 2.6+v*.3, 1.25), hp=500), .16, .06), -5, .02)], sub=(1.4, .05)),
 'kite': Gun('M', 1.05, [('m12b', .9, -8, .05)], [('flare', .95, -2, .26), ('baz', 1.1, -4, .25)], lambda v: [(A(eq(strm('sls', 9.5+v, 11.2+v, 1.35), hp=160), .32, .16), -1, .02)], sub=(1.2, .1)),
 'hive': Gun('H', 1.35, [('mossb', .6, -5, .08)], [('bazg', .82, 0, .34), ('tear', .7, -5, .2)], lambda v: [(A(eq(strm('mrocket', 9+v*2, 11+v*2, 1.0), hp=80), .42, .2), -3, .015)], sub=(1., .2)),
 # 巡航：冷發射＋渦輪
 'wisp': Gun('L', 1.0, [('cg', 1.0, -9, .03)], [('tear', 1.3, -1, .13)], lambda v: [(A(eq(strm('jet', 20.3+v, 22+v, 1.5), hp=300), .36, .2), -3, .03), (A(eq(strm('co2b', 1.95, 3.4, 1.3), hp=600), .1), -9, 0)], sub=(1.35, .07)),
 'cruise': Gun('M', 1.6, [('nova', .7, -8, .07)], [('bazg', .95, -1, .3), ('mortl', 1.0, -5, .2)], lambda v: [(A(eq(strm('jet', 20.3+v, 22.6+v, 1.1), hp=150), .55, .4), -3, .05), (A(eq(strm('sls', 15+v, 17+v, 1.2), hp=120), .4, .2), -5, .03)], sub=(1.1, .16)),
 'hound': Gun('H', 2.8, [('mossb', .42, -5, .14)], [('8gun', .8, 0, .6), ('baz1', .6, -3, .6)], lambda v: [(A(eq(strm('sls', 18+v, 21+v, .85), hp=60), .9, .7), -3, .06), (A(eq(strm('jet', 20.3+v, 23+v, .8), hp=200), .8, .5), -8, .1), (A(met('box', 0, .7), .2), -9, 0)], sub=(.9, .4), sat=2.),
 # 曲射：迫擊砲管的悶爆
 'lob': Gun('L', .75, [('m12b', 1.1, -11, .03)], [('mortg', 1.45, 0, .16), ('mort', 1.35, -5, .16)], lambda v: [(A(met('pipe', v, 1.3), .07), -15, .01)], sub=(1.35, .08), lf=1.2),
 'anvil': Gun('M', 1.3, [('nova', .62, -8, .06)], [('mortg', .95, 0, .3), ('mortl', .95, -4, .3)], lambda v: [(A(met('barrel', v, .9), .12), -11, .01)], sub=(1.1, .16), lf=1.15),
 'rain': Gun('H', 2.0, [('mossb', .45, -6, .10)], [('mort', .72, 0, .5), ('biggun', .95, -2, .45)], lambda v: [(A(met('barrel', v+3, .62), .2), -13, .01)], sub=(.95, .28)),
 # 奇械
 'caltrop': Gun('L', .85, [('m12', 1.3, -10, .03)], [('tear', 1.15, 0, .14)], lambda v: [(A(met('small', v*3, 1.0), .12), -11, .07), (A(met('small', v*3+7, 1.15), .1), -14, .19), (A(met('ratchet', v*4, 1.1), .05), -13, 0)], sub=(1.3, .07)),
 'ripsaw': Gun('M', 1.25, [('mossb', .82, 0, .09), ('marlin', .7, -5, .07)], [('sgold', .8, -8, .2)], lambda v: [(A(met('clang', v, .85), .4, .08), -8, .01), (A(met('anvil', v+4, 1.25), .3), -11, .015), (A(eq(strm('vari', 9+v, 10.4+v, 2.2), hp=500), .35), -12, .02)], sub=(1.15, .12)),
 'kiku': Gun('H', 2.6, [('m12', .42, -5, .12)], [('mortl', .62, 0, .8), ('canrev', .72, -2, .7)], lambda v: [(A(eq(strm('whoosh', .3, 2.4, .9), hp=120), .5, .2), -9, .08)], sub=(.85, .4), lf=1.05),
 # 蝕液：氣壓砲＋液體嘶聲
 'spit': Gun('L', .55, [('cg', .9, -4, .03)], [('tear', 1.9, 0, .08)], lambda v: [(A(eq(strm('steam', .14+v*1.12, .9+v*1.12, 1.2), hp=900), .13, .03), -3, .008)], sub=(1.35, .05)),
 'blight': Gun('M', 1.3, [('nova', .75, -7, .05)], [('mortg', 1.1, 0, .22)], lambda v: [(A(eq(strm('steam', .14+v*1.12, 1.3+v*1.12, .9), hp=600), .3, .1), -4, .03), (A(eq(strm('co2', 1.3+v*.4, 2.8+v*.4, .8), hp=700), .3), -9, .06)], sub=(1.15, .14)),
 'plague': Gun('H', 2.0, [('mossb', .48, -3, .12)], [('biggun', .85, 0, .45), ('mort', .6, -4, .4)], lambda v: [(A(eq(strm('steam', .14+v*1.12, 2.1+v*1.12, .62), hp=350), .5, .25), -3, .04), (A(eq(strm('co2', 1.3, 3.6, .55), hp=400), .5), -8, .08)], sub=(.92, .3)),
 # 電弧：真實放電
 'static': Gun('L', .45, [('ppsh', 1.15, -5, .025)], [('zap', 1.7, -4, .08)], lambda v: [(spark(v, 1.25, .10), 0, 0), (A(eq(strm('arcs', 34.4+v*.5, 35.1+v*.5, 1.3), hp=600), .1), -3, 0), (zapf(1700, 280, .3, .04), -15, 0)], sub=(1.35, .05)),
 'tesla': Gun('M', .75, [('marlin', .85, -5, .05)], [('zap', 1.15, 0, .16)], lambda v: [(spark(v+1, .95, .17), -1, 0), (A(eq(strm('tesla', 1+v, 2+v, .9), hp=400), .18), -4, .004), (zapf(900, 130, .5, .08, am=43), -15, 0)], sub=(1.15, .1)),
 'null': Gun('H', 2.4, [('mosinb', .45, -3, .14)], [('zap', .75, 0, .7), ('sharp', .8, -4, .5)], lambda v: [(spark(v, .6, .4), -2, 0), (A(eq(strm('giant', 21.9+v, 24.5+v, .9), hp=200), .5), -3, .01), (zapf(620, 44, 1.6, .3, .53, 8), -13, 0)], sub=(.85, .4), sat=2.),
 # 禁錮：魚叉砲＋鏈條；冷凍噴流見下
 'bolas': Gun('L', .85, [('marlinb', 1.15, 0, .08)], [('tear', 1.4, -6, .08)], lambda v: [(A(met('chain', v*2, 1.0), .22, .05), -9, .02)], sub=(1.3, .06)),
 'gaff': Gun('M', 1.5, [('arisaka', .62, 0, .14), ('mossb', .66, -4, .1)], [('37mm', .8, -4, .3)], lambda v: [(A(met('chain', v*2+5, .72), .4, .1), -9, .03), (A(met('clanks', v, .8), .15), -11, .015)], sub=(1.05, .16)),
 'frost': Jet('H', lambda ln: mix(ln, (strm('co2', 1.3, 1.3+ln*.72+.2, .72), 0), (eq(strm('nozzle', 4, 4+ln*.8+.2, .8), hp=300), -5), (eq(strm('winter', 20, 20+ln*.7+.2, .7), hp=80, lp=1200), -6)), lambda v: mix(.55, (A(gun('nova', v, .8), .04), -4), (A(strm('steam', .14+v*1.12, .7+v*1.12, .8), .2), 0), (A(met('ice2', v, 1.0), .12), -8, .03))),
 # 電漿：炮聲打底、放電做色彩
 'needle': Gun('L', .42, [('arb', 1.3, 0, .05), ('cg', 1.2, -6, .03)], [('zap', 2.0, -8, .06)], lambda v: [(spark(v, 1.5, .05), -8, 0), (zapf(2600, 520, .22, .04), -13, 0)], tone=[(60, 0), (400, -3), (3000, 3), (9000, 4), (16000, 2)], sub=(1.4, .04)),
 'quasar': Gun('M', .85, [('savb', .72, 0, .08)], [('zap', 1.3, -2, .16), ('37mm', 1.25, -5, .14)], lambda v: [(A(eq(strm('swing', 1.95+v*2, 3.2+v*2, 1.0), hp=150), .2, .06), -6, .015), (zapf(420, 92, .5, .11, .5, 4), -12, 0)], sub=(1.15, .12)),
 'dragon': Gun('H', 1.7, [('m12', .5, 0, .13)], [('napalm', 1.15, -1, .42), ('zap', .85, -4, .35)], lambda v: [(A(eq(strm('swing', 3.95, 6.2, .72), hp=80), .4, .15), -5, .02), (zapf(260, 56, 1.0, .2, .5, 5), -13, 0)], sub=(.95, .28)),
 # 奇點
 'vortex': Gun('M', 1.9, [('arisaka', .55, -3, .12)], [('sharp', .95, 0, .4)], lambda v: [(rise(A(eq(strm('air', 1.0, 2.6, 1.4), hp=200), .28)), -8, 0), (A(eq(strm('giant', 10.3+v, 12.3+v, .7), hp=120), .5), -5, .05), (zapf(210, 38, 1.4, .3, .5, 6), -9, .02)], sub=(1., .3), lf=1.2),
 'nova': Gun('H', 3.2, [('mossb', .38, 0, .2), ('mosinb', .4, -3, .2)], [('crisp', .7, 0, 1.0), ('zap', .6, -3, .9)], lambda v: [(A(eq(strm('giant', 21.9+v, 25+v, .7), hp=120), .9), -5, .02), (A(eq(strm('rumble', 10, 13, .8), hp=40), .8), -7, .05), (zapf(300, 34, 2.4, .5, .5, 7), -12, 0)], sub=(.8, .5), lf=1.1, sat=2.3),
 # 彈道飛彈：井蓋＋氣爆，半拍後真實火箭點火
 'judge': Gun('H', 4.2, [('mossb', .4, -3, .15)], [('canrev', .7, 0, .6)], lambda v: [(A(met('box', 0, .6), .3), -4, 0), (A(big('huge', 0, .85), .9, .1), -1, .26), (fade(A(eq(strm('sls', 19+v*2, 23+v*2, .82), hp=40), 1.3, 1.2), .15), 1, .26), (A(eq(strm('atlas', 24, 28, 1.0), hp=60), 1.2, 1.0), -4, .3)], sub=(.85, .6), n=2, lf=1.1, sat=2.2),
 # 噴焰：真實火焰噴射器
 'glaze': Jet('L', flamebase(1.45, -3, -9), lambda v: mix(.5, (A(big('tear', 0, 1.5), .06), -4), (A(strm('gas', 2.35+v*2.36, 3.1+v*2.36, 1.4), .16), 0))),
 'torch': Jet('M', flamebase(1.08, -8, -5), lambda v: mix(.6, (A(gun('moss', v, .8), .03), -9), (A(strm('gas', 2.7+v*2, 3.6+v*2, 1.0), .22), 0), (A(big('flare', 0, .9), .15), -3))),
 'inferno': Jet('H', flamebase(.80, -13, -1), lambda v: mix(.8, (A(gun('nova', v, .5), .05), -7), (A(big('napalm', 0, 1.0), .3), 0), (A(strm('gas', 4.71+v*2, 5.9+v*2, .7), .3), -1))),
 # 光束：變壓器電弧＋低頻哼聲＋細微合成音
 'leech': Jet('L', beambase(262, ('arcs', 2.0, 1.15), 1.6, 6, -9), lambda v: mix(.35, (A(gun('cg', v, 1.1), .02), -6), (spark(v, 1.2, .08), 0)), loud=-1),
 'jade': Jet('M', beambase(330, ('tesla', 9, 1.0), 1.25, 0, -8), lambda v: mix(.45, (A(gun('savb', v, .9), .03), -4), (spark(v+1, 1.0, .12), 0)), loud=-1),
 'drill': Jet('M', beambase(164, ('arcs', 12.0, .85), 1.0, 31, -8), lambda v: mix(.45, (A(gun('marlin', v, .7), .03), -3), (A(strm('vari', 12, 13, 1.6), .15), -5), (spark(v, .8, .12), 0)), loud=-1),
 'sunlance': Jet('H', lambda ln: beambase(98, ('tesla', 10, .7), .72, 17, -7)(ln)+norm(eq(strm('torch', 40, 40+ln*.7+.2, .7), hp=150))[:S(ln)]*.5, lambda v: mix(.7, (A(gun('mossb', v, .5), .05), -2), (A(big('zap', v, .9), .2), 0)), loud=0),
}

# ───────── 其他音效 ─────────
def J(ln, *L, hp=0, lp=0, g=1.5): x = mix(ln, *L); x = eq(x, hp=hp, lp=lp) if hp or lp else x; return sat(norm(x), g)
def vs(n, f): return [f(v) for v in range(n)]
def boom(size):
    ln, k, p, cr = {'L': (1.0, .22, 1.25, 'grenade'), 'M': (1.7, .42, 1.0, 'dyn'), 'H': (2.8, .8, .78, 'crisp')}[size]; P = {'L': ['gren', 'grenade', 'gren', 'shell'], 'M': ['crisp', 'single1', 'expdeb', 'bigdeb'], 'H': ['bigdeb', 'huge2', 'crisp', 'single2']}[size]
    def f(v): x = J(ln, (A(gun(['m12', 'nova', 'mossb'][v % 3], v, {'L': .9, 'M': .62, 'H': .45}[size]), .05*p**-1), -5), (A(big(P[v % 4], v, p*JIT[v]), k, .04), 0), (A(big('expmet', 0, p*1.1), k*1.3), -9, .03), (A(met('stone', v, .9), k), -21, .12+.05*v), g=2.1); return under(x, {'L': .10, 'M': .22, 'H': .34}[size], v, {'L': 1.2, 'M': 1., 'H': .85}[size], k*.8)
    return f
def deb(v, ln, g=0): return (A(eq(strm('girder', 3+v*7, 3+v*7+ln, .9), hp=200), ln*.35, .05), g)
def step(size):
    ln, p, k, r = {'L': (.42, 1.5, .06, .16), 'M': (.62, 1.15, .10, .30), 'H': (1.0, .85, .18, .45)}[size]
    def f(v): x = J(ln, (A(eq(big('burst', v, p*1.3), lp=900), k), -3), (A(met('drum', [1, 2, 4, 8, 14, 20][v], p*1.1), k*1.2), 0), (A(met('barrel', v*2, p*.8), k*.8), -8, .006), (A(met('thump', v, p*.9), k*.5), -13, .012), (A(eq(met('rock', v+2, p*1.2), hp=300), k*.8), -15, .02), (A(eq(strm('servo', 20+v, 20.6+v, p), hp=300), .12, .05), -25, .05), g=1.9); return under(x, r, v, p, k*1.2)
    return f
def hit(surf, kind):
    def f(v):
        q = JIT[v]
        if surf == 'mech': L = [(A(met(['anvil', 'target', 'hits', 'smith'][v % 4], v*3+1, .82*q), .09), 0), (A(gun('cg', v, 1.0), .015), -8), (A(met('barrel', v, 1.25), .06), -6)]
        elif surf == 'shield': L = [(A(eq(met('ice2', 1, 1.5*q), hp=600), .10), -4), (A(met('clang', v, 1.5*q), .16), -5), (zapf(1500*q, 620, .4, .08, 2.76, 2), -10)]
        elif surf == 'ground': L = [(A(met('50hit', [4, 7, 8, 9][v % 4], .9*q), .07), -2), (A(eq(met('rock', v+2, 1.3*q), lp=5000), .07), -3), (A(eq(big('burst', v, 1.7), lp=1500), .04), -6)]
        else: L = [(A(met('rock', v+2, 1.5*q), .08), -1), (A(met('50hit', v+2, 1.3*q), .05), -4), (A(gun('cg', v, .9), .02), -8), (A(met('ice2', 1, 1.1), .06), -12, .03)]
        if kind == 'kin': return J({'mech': .42, 'shield': .5, 'ground': .4, 'wall': .45}[surf], *L, *([(A(met('rico', v*2+1, 1.05*q), .2, .05), -14, .02)] if v % 4 == 2 and surf in ('mech', 'wall') else []))
        if kind == 'eng': return J(.5, *[(a, g-7, *d) for a, g, *d in L], (spark(v, 1.15*q, .09), 0), (A(eq(strm('arcs', 34.4+v*.4, 35+v*.4, 1.1), hp=700), .08), -4))
        x = J(1.0 if surf != 'mech' else .8, *[(a, g-4, *d) for a, g, *d in L], (A(big(['gren', 'grenade', 'gren', 'shell'][v % 4], v+1, 1.15*q), .20, .02), 0), (A(met('fall', v+1, 1.), .2), -15, .1), g=1.9); return under(x, .12, v, 1.2, .12)
    return f
def ui(*L, ln=.2, lp=9000): return lambda v=0: J(ln, *L, hp=90, lp=lp, g=1.2)
SFX = {   # 鍵: (變體數, 產生器, 目標響度, 要不要遠距版)
 'boom_L': (3, boom('L'), -11, 'L'), 'boom_M': (3, boom('M'), -10, 'M'), 'boom_H': (3, boom('H'), -9, 'H'),
 'death': (2, lambda v: under(J(4.2, (A(big('huge', 0, .8+.06*v), 1.3, .15), 0), (A(big(['crisp', 'bigdeb'][v], v, .8), .6), -2), (A(gun('mossb', v, .42), .15), -4), (A(big('glassmet', 0, .75), .9), -4, .28), (A(big('heavy', 0, .85), .7), -4, .62+v*.1), (A(strm('crusher', 4.6+v, 8.2+v, .75), 1.2, .4), -7, .25), (A(met('sweet', 1, .6), .5), -8, .9), (A(met('stone', 1, .7), .6), -10, 1.4), g=2.3), .34, v, .8, .6), -8.5, 'H'),
 'part': (2, lambda v: under(J(1.7, (A(big('expmet', 0, 1.1), .35), -1), (A(gun('nova', v, .7), .08), -3), (A(met('crash', 0, .85+.1*v), .4), -2, .01), (A(met('sweet', 1+v*3, .85), .35), -5, .1), (A(met('stone', v, .9), .4), -9, .45), (spark(v, .9, .2), -11, .03), g=1.9), .16, v, 1., .25), -10, 'M'),
 'fixed': (1, lambda v: J(.8, (A(met('ratchet', 6, 1.), .05), -6), (A(met('ratchet', 9, 1.), .05), -6, .1), (A(strm('steam', .14, .8, 1.2), .08), -14, .15), (A(met('hits', 0, .9), .15), 0, .34)), -16, 0),
 **{f'hit_{a}_{b}': (4 if b == 'kin' else 3, hit(a, b), {'kin': -14, 'eng': -14.5, 'exp': -11.5}[b], 0) for a in ('mech', 'shield', 'ground', 'wall') for b in ('kin', 'eng', 'exp')},
 'siren': (1, lambda v: fade(J(2.6, (strm('raid', 9, 11.8, 1.06), 0), (verb(strm('raid', 9.1, 11.8, 1.055), .8, .3, 2500, -4, .05, 3), -8), hp=200, lp=4200), .12, .7), -14, 0),
 'bounce': (3, lambda v: J(.75, (A(met('rico', [1, 3, 7][v], 1.1), .25), 0), (A(met('clang', v, 1.1), .2), -3), (A(met('anvil', v+2, 1.35), .15), -4), (A(gun('cg', v, .9), .015), -9)), -12.5, 0),
 'split': (2, lambda v: under(J(1.8, (A(big('shell', 0, 1.05+.08*v), .3), 0), (A(gun('mosin', v, .7), .06), -4), *[(A(gun('ar', j, .8+.05*j), .04), -11-j*.4, .10+j*.055+.012*(j*7 % 3)) for j in range(7)], (A(eq(strm('mrocket', 9+v, 10.6+v, 1.3), hp=400), .4), -10, .1), g=1.9), .16, v, 1., .2), -10, 'M'),
 'mine': (2, lambda v: under(J(.65, (A(met('barrel', v+1, 1.05), .08), 0), (A(met('bolt', 0, .9), .05), -5, .16), (A(met('dry', 1, 1.1), .05), -5, .30), (tone(1900, .06, ((1, 1),))*np.hanning(S(.06)), -20, .38)), .12, v, 1.3, .06), -15, 0),
 'well': (2, lambda v: under(J(2.2, (rise(A(eq(strm('air', 1.0+v*.3, 1.75+v*.3, 1.6), hp=200), .13))[-S(.3):], -5), (A(big('heavy', 0, .62), .6), 0, .28), (A(eq(strm('giant', 21.9+v, 24.5+v, .6), hp=80), .5), -5, .3), (zapf(150, 26, 1.7, .5, .5, 5), -7, .28), g=2.), .42, v, .8, .5), -10, 0),
 'orbital': (1, lambda v: under(J(4., (A(big('zap', 0, .7), .9), -1), (A(big('crisp', 1, .62), 1.2, .1), 0), (A(gun('mossb', 0, .38), .2), -2), (A(eq(strm('sls', 20, 24, .7), hp=60), 1., .6), -5, .1), (A(met('stone', 2, .6), .7), -13, 1.0), g=2.5), .36, 0, .75, .7), -8.5, 'H'),
 'blink': (2, lambda v: under(J(.85, (rise(A(eq(strm('co2', 1.3+v, 1.6+v, 1.6), hp=500), .06))[-S(.16):], -4), (A(gun('savb', v, 1.0), .05), -2, .15), (spark(v, 1.3, .12), 0, .15), (zapf(1700, 130, .4, .07, 1.5, 3), -9, .15)), .1, v, 1.2, .1), -12.5, 0),
 'rewind': (1, lambda v: under(J(1.5, (rise(A(big('zap', 0, 1.2), .3))[-S(.8):], -2), (rise(A(met('clang', 1, 1.0), .25))[-S(.7):], -8, .1), (A(met('hits', 0, .7), .15), 0, .8), (A(gun('nova', 0, .8), .05), -3, .8)), .1, 0, 1., .12), -13, 0),
 'mark': (1, lambda v: under(J(1.0, (A(met('cocks', 1, 1.), .08), -3), (A(met('anvil', 0, 1.5), .10), -7, .16), (A(met('anvil', 0, 1.5), .10), -7, .30), (A(met('smith', 0, 1.2), .3), 0, .44), (A(eq(big('burst', 1, 1.3), lp=400), .08), -5, .44)), .08, 0, 1.2, .1), -15, 0),
 'grapple': (2, lambda v: under(J(1.7, (A(gun('marlinb', v, .8), .07), 0), (A(met('chain', [2, 7][v], .9), .5, .3), -5, .03), (A(met('ratchet', 8, 1.1), .3, .2), -9, .06), (A(met('crash', 0, .8), .3), -2, .42), (A(met('barrel', v, .7), .15), -4, .42)), .14, v, 1., .14), -11, 0),
 'reflect': (3, lambda v: J(.55, (A(met('anvil', v+1, 1.7), .16), 0), (A(met('clang', v, 1.7), .12), -5), (A(met('rico', [1, 3, 7][v], 1.4), .1), -8)), -14.5, 0),
 'drone': (3, lambda v: J(.32, (A(gun('cg', v, 1.35), .03), 0), (spark(v, 1.7, .04), -6), (zapf(1700, 420, .15, .03), -14)), -14, 0),
 'st_burn': (2, lambda v: J(.95, (A(strm('gas', 2.35+v*2.36, 3.4+v*2.36, 1.1), .25), 0), (A(eq(strm('crackle', 4+v, 5+v), hp=700), .3), -9)), -13, 0),
 'st_acid': (2, lambda v: J(1.0, (A(eq(strm('steam', .14+v*1.12, 1.2+v*1.12, 1.1), hp=700), .25), 0), (A(eq(strm('nozzle', 8+v, 9+v, .8), hp=300), .3), -8)), -14, 0),
 'st_emp': (2, lambda v: under(J(1.5, (A(big('zap', v, .95), .4), 0), (spark(v, .8, .3), -2), (A(eq(strm('tesla', 9+v, 10.4+v, .8), hp=300), .4), -7), (zapf(800, 38, 1.1, .3, .5, 4), -12)), .14, v, 1., .2), -12, 0),
 'st_root': (2, lambda v: under(J(1.1, (A(met('jail', v+1, .8), .2), 0), (A(met('chain', 7+v, .8), .3), -7, .02), (A(met('hits', v, .65), .2), -2, .13)), .14, v, 1., .12), -12.5, 0),
 'step_L': (5, step('L'), -15, 0), 'step_M': (5, step('M'), -13.5, 0), 'step_H': (5, step('H'), -12, 0),
 'servo': (4, lambda v: fade(J(.42, (strm('servo', [.5, 20.2, 21.5, 23][v], [.5, 20.2, 21.5, 23][v]+.5, 1.05), 0), hp=200, lp=7000), .05, .18), -19, 0),
 'land': (2, lambda v: under(J(1.6, (A(big('heavy2', 0, .8+.06*v), .28), 0), (A(met('barrel', v, .55), .3), -4), (A(met('sweet', 1, .7), .3), -8, .02), (A(met('stone', v, .8), .3), -14, .12), (A(strm('steam', 1.26, 2.1, .8), .2), -14, .12), g=2.), .36, v, .85, .25), -11, 0),
 'jet': (2, lambda v: under(J(1.3, (fade(A(eq(strm('sls', 11+v*2, 12.5+v*2, 1.1), hp=80), .4, .2), .03), 0), (A(strm('co2', 1.2+v, 2.6+v, .9), .25), -7)), .12, v, 1., .3), -13, 0),
 'reload': (3, lambda v: J(.95, (A(met('pump', v+1, .72), .07), 0), (A(met('clip', 1, .7), .06), -4, .22), (A(met('ratchet', 6+v, .8), .05), -7, .34), (A(met('jail', 1, 1.2), .08), -1, .52), (A(met('bolt', v, .75), .06), -2, .60)), -15, 0),
 'empty': (3, lambda v: J(.16, (A(met('dry', v, 1.), .03), 0), hp=300), -19, 0),
 'cast': (2, lambda v: under(J(1.2, (A(strm('genup', 1.1, 2.4, 1.1), .3), -3), (A(strm('co2b', 1.95+v*.3, 3+v*.3, 1.), .2), -5), (A(met('hits', v, .75), .12), -3), (A(big('burst', v, 1.), .15), -2, .18)), .2, v, 1., .15), -13, 0),
 'charge': (2, lambda v: fade(J(.95, (strm('giant', 22+v, 22.8+v, .8)*np.linspace(.15, 1, S(1.0))[:len(strm('giant', 22+v, 22.8+v, .8))]**1.5, 0), (eq(strm('turbine', 5+v, 6.6+v, 1.5), hp=600)[:S(.95)]*np.linspace(0, 1, S(.95)), -8), hp=120), .05, .06), -15, 0),
 'shieldUp': (1, lambda v: under(J(1.2, (A(big('zap', 1, 1.1), .3), -2), (A(met('clang', 1, .8), .4), -5), (rise(A(eq(strm('steam', .14, 1.2, 1.4), hp=600), .2)), -10)), .1, 0, 1.1, .2), -14, 0),
 'hitme': (4, lambda v: under(J(.4, (A(met(['barrel', 'hollow'][v % 2], v*2+1, .8), .07), 0), (A(met('sweet', [1, 4][v % 2], .9), .06), -4), (A(gun('novab', v, .7), .03), -5), g=2.), .16, v, 1.2, .06), -12, 0),
 'ding': (3, lambda v: J(.16, (A(met('target', v+4, 1.7), .025), 0), (A(met('dry', 2, 1.3), .02), -6), hp=500), -18, 0), 'crit': (2, lambda v: J(.3, (A(met('anvil', v, 1.6), .06), 0), (A(gun('cg', v, 1.2), .015), -7), hp=250), -15, 0),
 'killd': (1, lambda v: under(J(.7, (A(met('smith', 0, .8), .2), 0), (A(big('gren', 0, 1.2), .1), -3)), .14, 0, 1.2, .1), -13, 0), 'pop': (3, lambda v: J(.18, (A(met('50hit', v+3, 1.2), .03), 0), (A(big('tear', 0, 2.2), .03), -6)), -18, 0),
 # 機庫與介面：真實的繼電器、槍機、氣動、鋼件
 'hover': (2, lambda v: ui((A(met('dry', 2+v, 1.8), .008), 0), ln=.06)(), -27, 0), 'tick': (2, lambda v: ui((A(met('load', v, 1.4), .006), 0), ln=.04)(), -25, 0), 'ui': (3, lambda v: ui((A(met('bolt', v+1, 1.1), .025), 0), (A(met('click', 2, 1.3), .03), -6), ln=.13)(), -20, 0), 'tab': (2, lambda v: ui((A(eq(strm('steam', .14, .5, 1.6), hp=1200), .04), -10), (A(met('cock', 1, 1.1), .04), 0, .06), ln=.2)(), -20, 0), 'back': (1, lambda v: ui((A(met('bolt', 5, .8), .05), 0), (A(eq(strm('steam', .14, .5, 1.2), hp=900), .05), -12, .02), ln=.2)(), -21, 0),
 'equip': (1, lambda v: under(J(1.1, (A(strm('garage', 2.4, 2.8, 1.3), .12, .1), -12), (A(met('jail', 1, .75), .15), 0, .2), (A(met('barrel', 0, .8), .12), -3, .2), (A(met('ratchet', 6, 1.), .04), -8, .36), (A(met('ratchet', 7, 1.05), .04), -8, .45), (A(strm('steam', .14, .7, 1.1), .1), -13, .52)), .18, 0, 1.1, .08), -14, 0),
 'wrench': (1, lambda v: J(.95, *[(A(met('ratchet', 6+j % 3, 1.+.02*j), .035), -5+j*.5, j*.08) for j in range(6)], (A(met('hits', 0, .9), .12), 0, .56)), -17, 0),
 'crateShake': (2, lambda v: under(J(1.0, *[(A(met('box', [1, 3, 5, 6, 8][(j+v) % 5], .9), .07), -j % 3*2, t) for j, t in enumerate((0, .13, .3, .42, .62))]), .12, v, 1.2, .06), -15, 0),
 'crateOpen': (1, lambda v: under(J(2.2, (A(strm('co2b', 1.95, 3.5, .9), .3), -4), (A(met('jail', 1, .6), .3), 0, .16), (A(met('box', 2, .7), .5, .3), -3, .3), (A(strm('air', .4, 2.2, .8), .5), -13, .4)), .2, 0, .9, .2), -13, 0),
 'gate': (1, lambda v: under(fade(J(3.2, (A(met('jail', 1, .55), .3), 0), (strm('box' if 0 else 'tram', 2, 5, .8)*1., -11, .15), (A(met('box', 2, .5), 1.0, .6), -5, .3), (A(met('jail', 3, .6), .35), -2, 2.5)), 0, .4), .2, 0, .85, .3), -14, 0),
 'lift': (1, lambda v: fade(J(1.3, (strm('garage', 3, 4.6, 1.2), 0), (A(met('jail', 2, 1.), .08), -4), *[(A(met('ratchet', 6+j % 3, 1.2), .02), -14, .05+j*.1) for j in range(10)]), .05, .3), -18, 0), 'spray': (1, lambda v: fade(J(1.0, (strm('nozzle', 5, 6.1, 1.0), 0), (A(met('small', 7, 1.4), .02), -6), hp=500), .04, .3), -20, 0),
 'clank': (2, lambda v: under(J(1.5, (A(met('jail', 1, .6), .25), 0), (A(met('barrel', v, .6), .25), -2), (A(met('pipe', 5, .7), .2), -9, .09), (A(met('stone', v, .8), .25), -13, .15), (A(strm('steam', 1.26, 2, .9), .15), -15, .16)), .3, v, .9, .15), -11.5, 0),
 'weld': (2, lambda v: fade(J(1.3, (strm('arc', .3+v*2.8, 1.6+v*2.8), 0), (eq(strm('hum', 6, 7.3), lp=600), -10), hp=80, lp=7500), .01, .3), -19, 0),
 'crateIn': (1, lambda v: fade(J(1.2, (strm('mrocket', 9, 10.4, 1.2)*1., -3), (eq(strm('wind', 6, 7.4, 1.4), hp=80), -2), (A(met('box', 3, .8), .06), -8), lp=5000), .5, .15), -16, 0),
 'crateLand': (1, lambda v: under(J(1.9, (A(big('heavy2', 0, .75), .35), 0), (A(met('crash', 0, .6), .4), -3), (A(met('jail', 1, .5), .3), -3), (A(met('sweet', 1, .7), .3), -9, .13), (A(met('stone', 0, .7), .5), -13, .2), g=2.), .36, 0, .8, .3), -10, 0),
 'coin': (1, lambda v: J(.6, *[(A(met('shells', [1, 6, 10, 14, 17, 20, 23][j], 1.2), .05), -j, j*.045) for j in range(7)], hp=800), -20, 0),
}
def bake_sfx(k): n, f, T, fs = SFX[k]; N = [level(fade(align(f(v), .0006), out=.04) if k not in ('siren', 'servo', 'charge', 'crateIn', 'lift', 'weld', 'spray', 'jet', 'cast', 'rewind', 'well', 'blink', 'shieldUp', 'gate') else f(v), T) for v in range(n)]; o = {'n': N}; o.update({'f': [level(far(x, fs, 3+i), T-4) for i, x in enumerate(N[:2])]} if fs else {}); return o

# ───────── 循環聲與環境 ─────────
def flat(x, w=.5, mn=.3): e = rms(x, w); return x/np.maximum(e/e.max(), mn)
def lay(ln, *L): return flat(mix(ln, *L), 1.2, .5)
def events(ln, items): return [(verb(pad(w, S(2.2)), 1.6, .5, 1800, -2, .04, 7), g, t) for w, g, t in items]
LOOP = {   # 鍵: (長度, 產生器, 響度, 交疊)
 'burn': (3.4, lambda n: lay(n, (eq(strm('rumble', 5, 5+n), hp=80), -4), (eq(strm('crackle', 3.8, 3.8+n), hp=300), 0), (strm('torch', 34, 34+n), -12)), -18, .4), 'acid': (3., lambda n: lay(n, (eq(strm('nozzle', 6, 6+n*.8+.1, .8), hp=500), 0), (eq(strm('press', .5, .5+n*.7+.1, .7), hp=300), -5)), -21, .4), 'emp': (3., lambda n: lay(n, (eq(strm('arcs', 12, 12+n), hp=300), 0), (eq(strm('hum', 6, 6+n), lp=900), -3)), -19, .4),
 'pull': (3.6, lambda n: lay(n, (eq(strm('atlas', 20, 20+n*.6+.1, .6), lp=400), 0), (eq(strm('wind', 6, 6+n*.8+.1, .8), hp=60), -2), (eq(tone(41, n, ((1, 1), (1.5, .5), (2.02, .3)), 3), lp=300), -5)), -15, .5), 'rotor': (2.6, lambda n: lay(n, (eq(strm('vari', 12, 12+n*1.8+.1, 1.8), hp=140, lp=5000), 0), (eq(strm('turbine', 5, 5+n*1.2+.1, 1.2), hp=900), -14)), -20, .4),
 'root': (3., lambda n: lay(n, (eq(strm('hum', 6, 6+n*.8+.1, .8), lp=700), 0), (eq(strm('girder', 18, 18+n), hp=150), -9)), -21, .4), 'dome': (4., lambda n: lay(n, (eq(strm('hum', 14, 14+n*.7+.1, .7), lp=500), -3), (tone(110, n, ((1, 1), (1.5, .5), (2.01, .4)), .7, .3), -9), (eq(strm('tesla', 9, 9+n*.7+.1, .7), hp=600), -16)), -21, .6),
 'jet': (3., lambda n: lay(n, (eq(strm('sls', 18, 18+n), hp=70), 0), (eq(strm('jet', 20.3, 20.3+n), hp=300), -6)), -16, .5), 'engine': (4., lambda n: lay(n, (eq(strm('gen', 3, 3+n*.7+.1, .7), lp=600), 0), (eq(strm('tram', 3, 3+n*.8+.1, .8), lp=900), -4)), -20, .6), 'repair': (3., lambda n: lay(n, (eq(strm('arc', 8, 8+n), hp=500, lp=8000), 0), (eq(strm('hum', 6, 6+n), lp=500), -5)), -22, .4),
 'hangar': (17., lambda n: mix(n, (eq(strm('gen', 1, 1+n), lp=900), -6), (eq(strm('tram', .5, 17.5), lp=700), -9), *events(n, [(met('jail', 1, .7), -8, 1.8), (met('pipe', 5, .8), -13, 5.2), (A(strm('rivet', 5.3, 6.2), .5, .3), -17, 7.4), (met('box', 2, .8), -10, 10.1), (strm('steam', 1.26, 2.2, .8), -15, 12.9)])), -25, .8),
 'salt': (16., lambda n: lay(n, (eq(strm('wind', 5, 5+n), lp=2500), 0), (eq(strm('winter', 10, 10+n), hp=200), -9)), -25, .8), 'kiln': (13., lambda n: mix(n, (eq(strm('furnace', .5, .5+n), lp=1500), 0), (eq(strm('rumble', 5, 5+n), hp=40, lp=600), -4), (eq(strm('crackle', 0, 11), hp=600), -19), *events(n, [(met('smith', 1, .6), -15, 4.), (met('barrel', 2, .5), -13, 9.)])), -25, .8),
 'port': (17., lambda n: mix(n, (eq(strm('wind', 20, 20+n), lp=1800), -3), (eq(strm('gen', 1, 1+n), lp=350), -9), *events(n, [(met('girder', 5, .6), -14, 2.5), (met('box', 2, .5), -9, 6.2), (met('chain', 8, .6), -18, 9.5), (met('jail', 3, .5), -10, 13.)])), -25, .8),
 'city': (17., lambda n: mix(n, (eq(strm('wind', 8, 8+n*.8+.1, .8), lp=1200), 0), (eq(strm('atlas', 20, 20+n), lp=220), -8), *events(n, [(eq(big('burst', 0, .7), lp=500), -14, 3.), (eq(big('heavy', 0, .7), lp=400), -15, 8.7), (met('stone', 1, .7), -21, 12.)])), -25, .8),
 'snow': (17., lambda n: lay(n, (eq(strm('winter', 14, 14+n), hp=90), 0), (eq(strm('wind', 22, 22+n), lp=700), -3)), -25, .8),
 'hook': (17., lambda n: mix(n, (eq(strm('wind', 12, 12+n), lp=1500), -2), (eq(strm('gen', 4, 4+n), lp=420), -10), *events(n, [(strm('steam', 1.26, 2.2, .7), -13, 2.), (met('girder', 5, .5), -18, 6.6), (strm('steam', 1.26, 2.2, .5), -16, 9.8), (met('pipe', 5, .6), -17, 13.4)])), -25, .8),
 'dam': (17., lambda n: lay(n, (eq(strm('furnace', .5, .5+n*.7+.1, .7), hp=300, lp=3200), 0), (eq(strm('wind', 30, 30+n), lp=2200), -6), (eq(strm('gen', 1, 1+n), lp=300), -11)), -24, .8),
}
def bake_loop(k): ln, f, T, xf = LOOP[k]; x = f(ln); return {'L': [level(loopify(x[:S(ln)], xf), T, .7)]}

# ───────── 打包：同步脈衝＋各段＋60 ms 間隔 → mp3 ─────────
SYNC, GAP = .15, .06; KBPS = {'w': 112, 's': 96, 'l': 80, 'm': 72}
def pulse(): n = S(.004); return .75*np.hanning(n)*np.sin(2*np.pi*2000*np.arange(n)/SR)
def encode(x, path, kb):
    path.parent.mkdir(parents=True, exist_ok=True); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kb}k', '-map_metadata', '-1', '-id3v2_version', '0', str(path)], input=x.astype(np.float32).tobytes(), check=True)
def decode(path): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, np.float32).astype(np.float64)
def pack(key, parts, kind, kb=0):
    """寫出聲片並回傳清單項目；解碼後峰值若超過 −1 dBFS 就整條降一點重編"""
    g = 1.
    for _ in range(4):
        buf = [pulse(), np.zeros(S(SYNC)-S(.004))]; at = S(SYNC); man = {}
        for tag, L in parts.items():
            for x in L:
                y = x*g
                if tag in 'LF' and kind in 'wlm': m = S(.05); y = np.concatenate([y[-m:], y, y[:m]]); man.setdefault(tag, []).append([round((at+m)/SR, 5), round(len(x)/SR, 5)])   # 循環段前後各多 50 ms，接點取在中間，編碼失真不會落在接縫
                else: man.setdefault(tag, []).append([round(at/SR, 5), round(len(x)/SR, 5)])
                buf += [y, np.zeros(S(GAP))]; at += len(y)+S(GAP)
        f = OUT/(key+'.mp3'); encode(np.concatenate(buf), f, kb or KBPS[kind]); d = decode(f); pk = np.abs(d[S(.05):]).max()
        if pk <= .885: break
        g *= .87/pk
    b = f.read_bytes(); man['v'] = hashlib.sha1(b).hexdigest()[:8]; man['b'] = len(b); return man
def job(a):
    key, kind = a; TOUCH.clear(); parts = WEAP[key].bake() if kind == 'w' else bake_sfx(key) if kind == 's' else bake_loop(key); return key, kind, pack({'w': 'w_', 's': 's_', 'l': 'l_'}[kind]+key, parts, kind), sorted(TOUCH.get('x', ()))
TOUCH = {}
def _wrap(f, path):
    def g(n, *a, **k): TOUCH.setdefault('x', set()).add(path(n)); return f(n, *a, **k)
    return g
gun = _wrap(gun, lambda n: F+GUNS[n][0]+'.wav'); big = _wrap(big, lambda n: BIG[n][0]); met = _wrap(met, lambda n: MET[n]); strm = _wrap(strm, lambda n: STR[n])

def main():
    av = sys.argv[1:]; only = av[av.index('--only')+1] if '--only' in av else ''; keys = [a for a in av if not a.startswith('--') and a != only]
    J = ([(k, 'w') for k in WEAP] if only in ('', 'guns') else [])+([(k, 's') for k in SFX] if only in ('', 'sfx') else [])+([(k, 'l') for k in LOOP] if only in ('', 'loops') else [])
    if keys: J = [j for j in J if j[0] in keys]
    mf = OUT/'manifest.json'; man = json.loads(mf.read_text()) if mf.exists() else {}; led = pathlib.Path(__file__).with_name('ledger_audio.json'); use = json.loads(led.read_text()).get('uses', {}) if led.exists() else {}
    with mp.Pool(3) as p:
        for k, kind, m, s in p.imap(job, J): man.setdefault({'w': 'gun', 's': 'sfx', 'l': 'loop'}[kind], {})[k] = m; use[f'{ {"w": "w_", "s": "s_", "l": "l_"}[kind]}{k}'] = s; print(k, round(m['b']/1024), 'KB', flush=True)
    if only == 'music' or not (only or keys):
        import gen_music
        for k, m, s in gen_music.bake(): man.setdefault('music', {})[k] = m; use['m_'+k] = s; print(k, round(m['b']/1024), 'KB', flush=True)
    mf.write_text(json.dumps(man, separators=(',', ':'))); idx = json.loads((RAW/'index.json').read_text()); need = sorted({f for s in use.values() for f in s})
    led.write_text(json.dumps(dict(note='所有素材為 CC0 或美國政府公有領域作品；下載與授權檢查見 tools/fetch_sfx.py，烘焙見 tools/gen_sfx.py', sources={f: idx[f] for f in need}, uses=use), ensure_ascii=False, indent=1)); print('合計', round(sum(m['b'] for g in man.values() for m in g.values())/1e6, 2), 'MB；素材', len(need), '檔')
if __name__ == '__main__': main()
