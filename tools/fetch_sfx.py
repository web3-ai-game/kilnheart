"""下載音效原始素材（全部 CC0 或公有領域，不需登入）到 tools/src/audio_raw/<來源>/。
只抓音檔；單檔上限 200 MB、總量上限 600 MB；已存在就跳過。執行：python3 tools/fetch_sfx.py"""
import concurrent.futures, json, pathlib, re, subprocess, sys, time, urllib.parse as U
ROOT = pathlib.Path(__file__).resolve().parent/'src'/'audio_raw'; UA = 'asset-fetch/1.0'
IA = 'https://archive.org/download/'; FFL = 'the-free-firearm-sound-effects-library-by-still-north-media'
# 南加大電影學院音效典藏：項目 → 要用的檔（用名稱片段比對 flac）
USC = {
 'SSE_Library_GUNS': ['Gatling gun', 'Bazooka', 'Mortar', '37mm', 'Large shells flies', '50 cal', 'Large machine gun', 'M16', 'Machine gun bursts with echo', '6 inch', '8 inch', '8? gun', 'Big cannon', 'Cannon shot', 'Elephant', 'SHOTGUN/', 'Cock and fire', 'Cocking', 'Loading shotgun', 'Loading a clip', 'FLARE_Flare gun', 'Tear gas'],
 'SSE_Library_EXPLOSIONS': ['Dull explosion', 'Dynamite', 'falling debris', 'Explosion; good', 'Grenade', 'Hand grenade', 'Heavy explosion', 'Heavy sharp', 'Land explosion', 'Large explosion', 'Napalm bomb explosion', 'Single', 'Violent', 'muffled', 'rumble', 'bomb or shell'],
 'SSE_Library_BULLETS': ['50 cal', 'Machine gun ric', 'Rifle ric', 'Ejecting', 'metal targets', 'Loading cart'],
 'SSE_Library_FIRE': ['Flame thrower', 'gas jets', 'with rumble', 'Heavy fire', 'Flare whoosh', 'Fire bomb', 'Acetylene'],
 'SSE_Library_AIRCRAFT': ['Small rocket', 'Multiple rocket', 'V2', 'Atlas'],
 'SSE_Library_AIR': ['BURST/AIRBrst_Carbon', 'BURST/AIRBrst_Steam', 'Air nozzle'],
 'SSE_Library_ELECTRICITY': ['Electrical arcing and', 'metal vibration', 'Huge hissing', 'Loud electrical', 'Tesla', 'lightning explosions'],
 'SSE_Library_MOTORS': ['SERVO', 'TURBINE', 'generator starting'],
 'SSE_Library_METAL': ['Large hard metal', 'Heavy metal objets', 'anvil with', 'Metal barrel', 'Metal hits against', 'Metal objects hitting', 'GIRDERS', 'crash metal sweetener', 'CAR CRUSHER', 'Shooting gallery or'],
 'SSE_Library_MACHINES': ['Metallic pounding', 'Power riveting', 'Generator building'],
 'SSE_Library_CHAINS': ['Rattling'], 'SSE_Library_ROCKS': ['Heavy stone'], 'SSE_Library_ICE': ['ice'], 'SSE_Library_DOORS': ['garage', 'boxcar', 'Jail'], 'SSE_Library_ALARMS': ['Single air raid'],
 'SSE_Library_MECHANICAL': ['Metal clicks'],
 'Red_Library_Explosions': ['R09-47', 'R09-49', 'R09-52', 'R09-53', 'R11-53', 'R28-38', 'R29-33', 'R30-01', 'R30-06', 'R30-07', 'R30-12'],
 'Red_Library_Guns_Machine': ['R12-01', 'R12-04', 'R12-06', 'R12-10', 'R30-43', 'R30-20'],
 'Red_Library_Guns_Misc': ['R11-48', 'R11-52', 'R11-57', 'R11-58', 'R28-40', 'R12-24', 'R12-26'],
 'Red_Library_Metal': ['R08-55', 'R15-05', 'R15-07', 'R16-31', 'R16-34', 'R16-35', 'R27-37', 'R27-39', 'R16-30'],
 'Red_Library_Weapons_Misc': ['R11-56'], 'Red_Library_Sci-Fi': ['R29-58', 'R21-41'], 'Red_Library_Aircraft_Jets': ['R02-42'],
 'Red_Library_Air_Industry': ['R17-01', 'R19-39', 'R28-07', 'R28-35', 'R30-13'], 'Red_Library_Machines_2': ['R29-07', 'R29-15', 'R30-10', 'R21-36'], 'Red_Library_Tools': ['R18-01'],
 'Red_Library_Fire': ['R09-60', 'R09-57', 'R27-33', 'R30-09'], 'Red_Library_Nature_Wind': ['R22-11', 'R27-28'],
 'GOLD_TAPE_33_Explosions_and_War': ['G33-01', 'G33-02', 'G33-03', 'G33-05', 'G33-10', 'G33-12', 'G33-15', 'G33-16', 'G33-17', 'G33-19', 'G33-20', 'G33-25', 'G33-29', 'G33-30'],
 'GOLD_TAPE_35_Gun_Shots': ['G35-03', 'G35-09', 'G35-11', 'G35-14', 'G35-15'],
 'GOLD_TAPE_32_Electricity': ['G32-01', 'G32-03', 'G32-05', 'G32-08', 'G32-10', 'G32-12', 'G32-15'],
 'GOLD_TAPE_08_09_10_11_Aircraft-Jets': ['G08-18', 'G08-20', 'G09-21'],
}
# Still North Media 槍聲庫（archive.org 可直接取 zip 內單檔）
GUNS = {'AK-47': 'C_27P C_28P C_31P C_36P', 'AR-15': 'D_24P D_32P', 'Arisaka': 'E_18P E_25P', 'Marlin 336': 'I_17P I_22P', 'Model 12': 'K_17P K_22P', 'Mosin Nagant': 'M_21P M_26P', 'Mossberg': 'N_26P N_30P', 'Nova': 'O_17P O_21P', 'PPSh': 'P_22P P_30P P_32P', 'SKS': 'U_14P U_19P', 'Savage 10 .300 Blackout': 'T_17P T_27P', 'Tikka': 'W_24P W_29P', 'Carl Gustav M45': 'G_24P G_33P', '1917': 'B_16P'}
MISC = {
 'nps': ['https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-cannon.mp3'],
 'nasa': ['https://upload.wikimedia.org/wikipedia/commons/d/d9/Artemis_II_Live_Launch_Coverage_-_Pad_Camera_Site_4_%28KSC-20260401-AU-LMM01-0001-Artemis_II_Live_Launch_Coverage_Pad_Camera_Site_4%29.wav'],
}
total = lambda: sum(f.stat().st_size for f in ROOT.rglob('*') if f.is_file())
def get(url, out):
    if out.exists() and out.stat().st_size > 1000: return True
    if total() > 560e6: print('總量接近 600 MB，停止'); return False
    out.parent.mkdir(parents=True, exist_ok=True); tmp = out.with_suffix('.part')
    r = subprocess.run(['curl', '-sfL', '-m', '300', '--retry', '2', '--max-filesize', '200000000', '-A', UA, '-o', str(tmp), url]); time.sleep(.4)
    if r.returncode or not tmp.exists(): print('失敗', r.returncode, url); tmp.unlink(missing_ok=True); return False
    tmp.rename(out); return True
clean = lambda n: re.sub(r'[^A-Za-z0-9.+-]+', '_', n)
def main():
    jobs = []
    for g, ids in GUNS.items():
        for i in ids.split(): jobs.append((f'{IA}{FFL}/Prepared%20SFX%20Library.zip/'+U.quote(f'Prepared SFX Library/{g}/{i}.wav', safe=''), ROOT/'firearm'/clean(f'{g}_{i}.wav'), dict(page='https://archive.org/details/'+FFL, title=f'{g} {i}', license='CC0 1.0', author='Still North Media（Ben Jaszczak、Brian Nelson、Kevin Heras、Matthew Nanney）')))
    for k, urls in MISC.items():
        for url in urls:
            n = U.unquote(url.split('/')[-1]); jobs.append((url, ROOT/k/clean(n), dict(page={'nps': 'https://www.nps.gov/subjects/sound/sounds-cannon.htm', 'nasa': 'https://commons.wikimedia.org/wiki/File:'+n}[k], title=n, license='Public Domain（美國政府作品）', author={'nps': 'U.S. National Park Service', 'nasa': 'NASA Kennedy Space Center'}[k])))
    for item, pats in USC.items():
        meta = json.loads(subprocess.run(['curl', '-sfL', '-A', UA, 'https://archive.org/metadata/'+item], capture_output=True).stdout); lic = meta['metadata'].get('licenseurl', '')
        if 'publicdomain/zero' not in lic: print('授權不是 CC0，略過', item, lic); continue
        names = [f['name'] for f in meta['files'] if f['name'].endswith('.flac')]; hits = []
        for p in pats:
            hit = [n for n in names if p in n]; hits += [n for n in hit if n not in hits]
            if not hit: print('找不到', item, p)
        for n in hits: jobs.append((IA+item+'/'+U.quote(n), ROOT/'usc'/item/clean(n.split('/')[-1].replace('_CS_USC', '').replace('_CHS_USC', '')), dict(page='https://archive.org/details/'+item, title=n, license='CC0 1.0', author='USC Cinematic Arts / Sunset Editorial（Craig Smith 典藏）')))
    print('共', len(jobs), '檔', flush=True)
    with concurrent.futures.ThreadPoolExecutor(3) as ex: ok = list(ex.map(lambda j: get(j[0], j[1]), jobs))
    (ROOT/'index.json').write_text(json.dumps({str(o.relative_to(ROOT)): dict(url=u, **m) for (u, o, m), k in zip(jobs, ok) if k}, ensure_ascii=False, indent=1)); print('完成', sum(ok), '檔', round(total()/1e6), 'MB')
if __name__ == '__main__': main()
