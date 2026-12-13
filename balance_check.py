import math

results = []

def check(name, ok, detail):
    results.append((name, ok, detail))

fuel_net = 1.5 / 0.5 - 1
check("新手期燃料净余", abs(fuel_net - 2) < 1e-9, f"拾掇期望3/分钟 - 灯1/分钟 = {fuel_net}/分钟")

idle_window = 10 / 1
check("挂机窗口与来访者触发对齐", idle_window >= 600 / 60, f"灯膛10柴可撑{idle_window}分钟 >= 触发600秒")

stove_food = 4 / 2
pop6_eat = 6 / 3
check("食物闭环零余量(6人口)", abs(stove_food - pop6_eat) < 1e-9, f"灶产能{stove_food}/分钟 vs 6人消耗{pop6_eat}/分钟")

traps_per_stove = (2 / 2) / (1 / 3)
check("陷阱-灶配比", abs(traps_per_stove - 3) < 1e-9, f"每灶需{traps_per_stove}座陷阱")

core_round_food = 2 * 28 * 0.5
carry1 = 20 + 10
check("核心方往返干粮<=背架1负重", core_round_food <= carry1, f"需{core_round_food} <= {carry1}")

wall_round_food = 2 * 40 * 0.5
carry2 = 20 + 20
check("界墙往返干粮<=背架2负重", wall_round_food <= carry2, f"需{wall_round_food} <= {carry2}")

iron_time = 60 / (3 * 0.5)
stone_time = 100 / (3 * 1)
check("门材料并行产出<=120分钟", max(iron_time, stone_time) <= 120, f"铁{iron_time}分钟/石{stone_time}分钟")

r_min, wall, core = 44, 40, 28
check("裁剪无软锁", r_min > wall > core, f"R_min={r_min} > 界墙{wall} > 核心方{core}")

raid_cap = 16
guard_needed = math.ceil(raid_cap / 2)
check("劫掠上限可防御", guard_needed <= 24, f"强度上限{raid_cap}需守夜{guard_needed}人 <= 人口上限24")

def bcost(base, mult, n):
    return sum(math.floor(base * mult ** i) for i in range(n))

hut2 = bcost(20, 1.6, 2)
trap3 = bcost(10, 1.2, 3)
wood_need = hut2 + trap3 + 20
wood_rate = 1.5 + 3
t_food = wood_need / wood_rate
check("成长期食物闭环预算<=90分钟", t_food <= 90, f"方木需求{wood_need}(棚屋x2={hut2}+陷阱x3={trap3}+灶20), 产出{wood_rate}/分钟 -> {t_food:.1f}分钟")

core_travel_min = 2 * 28 * 20 / 60
check("核心方往返行程<=25分钟", core_travel_min <= 25, f"{core_travel_min:.1f}分钟")

wood_p1 = 0.25 * 2
t_first_hut = 20 / (0.5 * 3)
check("首座棚屋预算(来访者后)", t_first_hut <= 20, f"方木20 / 采集期望1.5每分钟 = {t_first_hut:.1f}分钟")

all_ok = True
for name, ok, detail in results:
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: {detail}")
    all_ok = all_ok and ok
print("ALL PASS" if all_ok else "HAS FAILURES")