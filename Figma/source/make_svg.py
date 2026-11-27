from pathlib import Path
p=Path(r'C:\Users\Honor\Documents\Codex\2026-11-28\x20\outputs\Postcode_C1_Operator_Workstation.svg')
W,H=1920,1200
parts=[]
def add(s): parts.append(s)
def rect(x,y,w,h,fill,rx=0,stroke='none',sw=1): add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')
def txt(x,y,s,size=14,color='#17202B',weight=400,anchor='start',family='Inter, Arial, sans-serif'):
    s=str(s).replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
    add(f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" font-weight="{weight}" fill="{color}" text-anchor="{anchor}">{s}</text>')
def line(x1,y1,x2,y2,color='#E5E9EF',sw=1): add(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="{sw}"/>')
def pill(x,y,w,label,bg,fg,fs=12):
    rect(x,y,w,24,bg,12); txt(x+w/2,y+16,label,fs,fg,600,'middle')
def card(x,y,w,h): rect(x,y,w,h,'#FFFFFF',12,'#E2E7ED')
add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">')
add('<defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="#F6F8FA"/><stop offset="1" stop-color="#EEF2F6"/></linearGradient><filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="8" flood-color="#10263D" flood-opacity=".07"/></filter></defs>')
rect(0,0,W,H,'url(#bg)')
# top bar
rect(0,0,W,68,'#FFFFFF'); line(0,67,W,67)
rect(22,15,38,38,'#E31D3B',10); txt(41,41,'П',22,'#FFFFFF',700,'middle')
txt(76,31,'ПОЧТА',11,'#687587',700); txt(76,49,'Исходящая почта',17,'#17202B',650)
line(252,15,252,53)
txt(278,29,'ОПС 620000',14,'#17202B',650); txt(278,48,'Демо-ОПС · рабочая смена',11,'#738093')
pill(465,22,118,'СИНТЕТИЧЕСКИЕ ДАННЫЕ','#EEF3FF','#355D9A',10)
txt(1877,29,'Оператор',13,'#344052',600,'end'); txt(1877,48,'Смена 08:00–20:00',11,'#738093',400,'end')
# nav rail
rect(0,68,76,H-68,'#152B43')
for yy,label,ico,active in [(100,'Обработка','↗',True),(159,'Ёмкости','▣',False),(218,'Документы','▤',False),(277,'История','◷',False)]:
    if active: rect(8,yy-17,60,46,'#244560',10)
    txt(38,yy+5,ico,21,'#FFFFFF' if active else '#AEBBCA',500,'middle'); txt(38,yy+27,label,9,'#DCE6F0' if active else '#AEBBCA',500,'middle')
# content title
x=104
txt(x,111,'Подготовка исходящей почты',27,'#15243A',700)
txt(x,137,'Проверьте отправление — система подберёт маршрут и подходящую ёмкость',13,'#708093')
pill(1680,96,194,'СЕССИЯ АКТИВНА','#E8F7EF','#21804D',10)
# stepper
card(104,158,1770,74)
steps=[('1','Сканирование','done'),('2','Проверка','active'),('3','Комплектация',''),('4','Документы','')]
for i,(n,label,state) in enumerate(steps):
    sx=132+i*425
    col='#1E9B66' if state=='done' else ('#E31D3B' if state=='active' else '#9AA7B5')
    rect(sx,178,30,30,col,15); txt(sx+15,199,'✓' if state=='done' else n,14,'#FFFFFF',700,'middle')
    txt(sx+42,198,label,14,'#1C2A3A' if state else '#8995A4',600 if state else 500)
    if i<3: line(sx+205,193,sx+390,193,'#DFE5EB',2)
# main left area
card(104,252,1082,700); card(1206,252,668,700)
txt(128,285,'Проверить отправление',17,'#172638',700)
txt(128,307,'Сканируйте ШИ или введите его вручную',12,'#778598')
rect(128,326,762,54,'#FFFFFF',9,'#CBD4DE')
txt(151,359,'▣',19,'#64748B',500); txt(183,359,'80001234567890',16,'#192A3C',550)
pill(770,341,100,'НАЙТИ  ↵','#F0F3F7','#485769',10)
rect(902,326,260,54,'#E31D3B',9); txt(1032,359,'＋  Создать запись',14,'#FFFFFF',650,'middle')
pill(128,397,155,'СЦЕНАРИЙ · ПРИЁМ','#F0F3F7','#64748B',10)
pill(291,397,155,'ВОЗВРАТ','#FFFFFF','#69788A',10); pill(454,397,155,'ДОСЫЛ','#FFFFFF','#69788A',10)
line(128,438,1162,438)
txt(128,468,'Найдено отправление',15,'#172638',700); pill(999,450,150,'УЖЕ В ЁМКОСТИ','#E6F6EE','#21804D',9)
# shipment main fields
rect(128,482,1034,102,'#F8FAFB',10)
txt(150,511,'ШИ',10,'#7B8795',600); txt(150,539,'80001234567890',15,'#172638',650)
txt(397,511,'Вид / группа',10,'#7B8795',600); txt(397,539,'Письмо · PO',14,'#172638',600)
txt(670,511,'Масса',10,'#7B8795',600); txt(670,539,'0,085 кг',14,'#172638',600)
txt(861,511,'Назначение',10,'#7B8795',600); txt(861,539,'101000 · индекс назначения',14,'#172638',600)
txt(150,568,'Поток: Приём',11,'#667487'); txt(397,568,'Классификация: STANDARD',11,'#667487'); txt(670,568,'Источник: тестовая база',11,'#667487'); txt(861,568,'Данные синтетические',11,'#667487')
# checks
for yy,title,sub,st in [(612,'Допуск к обработке','Отправление уже назначено в активную ёмкость','Пройдено'),(676,'Маршрут','Правило route-001 · демо-план 620000','Определён')]:
    rect(128,yy,1034,52,'#FFFFFF',8,'#E6EBF0')
    rect(145,yy+14,23,23,'#E7F6EE',12); txt(156,yy+31,'✓',13,'#21804D',700,'middle')
    txt(181,yy+23,title,13,'#273548',650); txt(181,yy+41,sub,11,'#758295')
    pill(1010,yy+14,132,st.upper(),'#E6F6EE','#21804D',9)
# route distinct
rect(128,745,1034,84,'#F8FAFC',9,'#E6EBF0')
txt(150,770,'НАПРАВЛЕНИЕ ЁМКОСТИ',9,'#738093',700); txt(150,803,'DEMO-DIRECTION-01',20,'#182A3E',700)
txt(505,770,'НАПРАВЛЕНИЕ НАКЛАДНОЙ',9,'#738093',700); txt(505,803,'DEMO-INVOICE-01',20,'#182A3E',700)
pill(905,777,226,'Маршрут из справочника','#EDF2F8','#52667E',10)
# add selection
rect(128,849,1034,78,'#FFF8E8',9,'#F2DEA8')
txt(150,876,'ПОДХОДЯЩАЯ ОТКРЫТАЯ ЁМКОСТЬ',9,'#8A6A1F',700)
txt(150,904,'DEMO-BAG · synthetic model  /  № CNT-DEMO-001',14,'#3B3425',650)
txt(712,877,'1 вложение · 0,385 / 10 кг',12,'#68572F',600)
rect(980,866,160,42,'#E8F0EB',8); txt(1060,892,'Уже включено',13,'#4C6858',650,'middle')
# right containers

txt(1230,285,'Открытые ёмкости',17,'#172638',700); pill(1760,267,82,'1 ОТКР.','#F0F3F7','#637286',9)
txt(1230,307,'Автоподбор по направлению и совместимости',11,'#778598')
# container cards
for i,(yy,name,dir,weight,count,sel) in enumerate([(326,'CNT-DEMO-001','DEMO-DIRECTION-01','0,385 / 10 кг','1 вложение',True)]):
    rect(1230,yy,620,82,'#FFFDF8' if sel else '#FFFFFF',9,'#E5B844' if sel else '#E4E9EE',2 if sel else 1)
    txt(1248,yy+25,name,13,'#1F2D3D',650); pill(1740,yy+10,94,'АВТОПОДБОР','#FFF1C9','#846019',8) if sel else None
    txt(1248,yy+47,'Направление '+dir+' · Модель DEMO-BAG',11,'#718093')
    txt(1248,yy+68,count,10,'#718093'); txt(1830,yy+67,weight,11,'#3E4D60',600,'end')
line(1230,627,1850,627)
txt(1230,657,'Состав выбранной ёмкости',14,'#243448',650)
txt(1835,657,'Открыта · можно менять',10,'#238052',600,'end')
for i,(yy,shi,typ,kg) in enumerate([(681,'80001234567890','Письмо · ACCEPTANCE','0,085 кг')]):
    line(1230,yy+24,1850,yy+24)
    txt(1248,yy+8,shi,11,'#26364A',600); txt(1248,yy+22,typ,9,'#8390A0'); txt(1830,yy+15,kg,11,'#46566B',500,'end')
rect(1230,789,620,92,'#F7F9FB',9)
txt(1248,814,'Масса вложений',10,'#7D8998'); txt(1830,814,'0,085 кг',12,'#25364B',650,'end')
txt(1248,837,'Масса тары 0,30 кг',10,'#7D8998'); txt(1830,837,'Итого 0,385 / 10 кг',12,'#25364B',650,'end')
rect(1230,895,620,38,'#FFFFFF',8,'#DCE3EA'); txt(1540,920,'Открыть состав ёмкости  ↗',12,'#53657A',600,'middle')
# footer
rect(76,970,W-76,230,'#FFFFFF'); line(76,970,W,970)
txt(104,1010,'История смены',16,'#192A3E',700); txt(104,1034,'Последние действия оператора',11,'#788596')
# timeline
for x0,clock,label in [(104,'10:42:18','Найдено 80001234567890'),(424,'10:39:02','Назначено CNT-DEMO-001'),(756,'10:31:44','Проверена запись')]:
    rect(x0,1061,8,8,'#E31D3B',4); txt(x0+18,1070,clock,10,'#718093',550); txt(x0+18,1095,label,12,'#334256',550)
txt(1810,1146,'Макет C1 · рабочее место оператора · синтетические данные',10,'#8793A2',400,'end')
add('</svg>')
p.write_text('\n'.join(parts),encoding='utf-8')
print(p, p.stat().st_size)







