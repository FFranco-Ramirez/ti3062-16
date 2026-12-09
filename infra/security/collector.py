#!/usr/bin/env python3
import datetime as dt
import json, os, pathlib, re, subprocess, sys, tempfile, socket, shlex
D=pathlib.Path('/var/lib/cloudops-audit')
HOST=socket.gethostname().lower()

TRACE=[]
# Record only known, read-only audit commands. Never read private keys or TOTP secrets.
def safe_output(args, value, filtered=True):
    value = value or ''
    if isinstance(value, bytes): value=value.decode('utf-8','replace')
    if filtered and args[0].endswith('sshd'):
        allowed={'permitrootlogin','passwordauthentication','pubkeyauthentication','maxauthtries','maxsessions','clientaliveinterval','clientalivecountmax','allowgroups','allowusers','denyusers','denygroups','authenticationmethods','kbdinteractiveauthentication'}
        value='\n'.join(l for l in value.splitlines() if l.split(' ',1)[0] in allowed)
    elif filtered and args[0]=='ssh-keygen':
        value='\n'.join(re.sub(r'^(\d+\s+\S+).*?(\([^()]+\))$',r'\1 [comentario omitido] \2',l) for l in value.splitlines())
    elif filtered and args[0]=='sudo':
        value='\n'.join(l for l in value.splitlines() if re.match(r'^\s*\(',l))
    value=re.sub(r'(?i)(sk-ant-[A-Za-z0-9_-]+|(?:password|api[_-]?key|token|secret)\s*[=:]\s*[^\s,;]+)', '[REDACTADO]',value)
    if 'PRIVATE KEY-----' in value: return '[SALIDA OMITIDA: material privado]'
    return value[:6000]+('\n[Salida recortada a 6000 caracteres]' if len(value)>6000 else '')

def cmd(*args, timeout=10):
    try:
        p=subprocess.run(args,capture_output=True,text=True,timeout=timeout,env={**os.environ,'LC_ALL':'C'})
        rc,out,err=p.returncode,p.stdout,p.stderr
    except subprocess.TimeoutExpired as e: rc,out,err=124,e.stdout or '',(e.stderr or b'')
    except OSError as e: rc,out,err=125,'',str(e)
    # SSH pull transports evidence, not a test; do not duplicate its entire output.
    if args[0]!='ssh':
        TRACE.append(dict(argv=list(args),command=shlex.join(args),exit_code=rc,stdout=safe_output(args,out),stderr=safe_output(args,err,False)))
    return rc,(out.decode('utf-8','replace') if isinstance(out,bytes) else out).strip()

def collect():
    TRACE.clear()
    checks=[]
    def add(id,name,ok,evidence,framework):
        checks.append(dict(id=id,name=name,status='PASS' if ok is True else 'FAIL' if ok is False else 'MANUAL' if ok is None else 'ERROR',evidence=evidence,framework=framework))
    def ssh(user):
        rc,s=cmd('/usr/sbin/sshd','-T','-C',f'user={user},host=web-16,addr=10.16.1.39')
        config={}
        for line in s.splitlines():
            key,sep,value=line.partition(' ')
            if sep: config[key]=(config.get(key,'')+' '+value).strip() if key in ('allowgroups','allowusers','denyusers','denygroups') else value
        return rc,config
    rc,c=ssh('admin16')
    for k,v,n in [('permitrootlogin','no','Root por SSH bloqueado'),('passwordauthentication','no','Contraseña SSH deshabilitada'),('pubkeyauthentication','yes','Autenticación por llave'),('maxauthtries','3','Máximo 3 intentos')]:
        add('SSH-'+k,n,c.get(k)==v if rc==0 else 'error',f'sshd -T: {k}={c.get(k,"sin dato")}', 'PR.AA / IA, AC')
    ok=rc==0 and c.get('maxsessions','').isdigit() and int(c['maxsessions'])<=3 and c.get('clientaliveinterval','').isdigit() and int(c['clientaliveinterval'])>0 and c.get('clientalivecountmax','').isdigit() and 0<int(c['clientalivecountmax'])<=3
    add('SSH-LIMITS','Límites y sesión SSH',ok if rc==0 else 'error', 'sshd -T: '+', '.join(k+'='+c.get(k,'?') for k in ('maxsessions','clientaliveinterval','clientalivecountmax')), 'PR.AA / AC')
    groups=set(c.get('allowgroups','').split()); required={'administracion16','desarrollo16','auditoria16'}
    add('SSH-GROUPS','Grupos autorizados por SSH',required<=groups if rc==0 else 'error','AllowGroups: '+', '.join(sorted(groups)), 'PR.AA / AC')
    denied='ubuntu' in c.get('denyusers','').split()
    add('SSH-BOOTSTRAP','Acceso provisional ubuntu retirado',denied if rc==0 else 'error','Evaluación de DenyUsers y AllowGroups; requiere confirmación de acceso efectivo', 'PR.AA / AC')
    pam=pathlib.Path('/etc/pam.d/sshd').read_text() if pathlib.Path('/etc/pam.d/sshd').exists() else ''
    pam_ok=any(re.match(r'^\s*auth\s+required\s+pam_google_authenticator\.so(?:\s|$)',l) and 'nullok' not in l for l in pam.splitlines())
    secret=pathlib.Path('/home/admin16/.google_authenticator')
    cmd('grep','-E',r'^\s*auth\s+required\s+pam_google_authenticator\.so','/etc/pam.d/sshd')
    cmd('stat','-c','%a %U',str(secret))
    enrolled=secret.is_file() and secret.stat().st_mode & 0o077 == 0
    add('MFA','TOTP administrativo configurado',c.get('authenticationmethods')=='publickey,keyboard-interactive:pam' and c.get('kbdinteractiveauthentication')=='yes' and pam_ok and enrolled if rc==0 else 'error','Configuración efectiva SSH, módulo PAM obligatorio y archivo TOTP protegido (sin leer secreto)', 'PR.AA / IA')
    roles=True; keys=True; perms=True; rules=True
    for user,group,area in [('admin16','administracion16','administracion'),('dev16','desarrollo16','desarrollo'),('audit16','auditoria16','auditoria')]:
        r,g=cmd('id','-gn',user); roles &= r==0 and g==group
        p=pathlib.Path('/home')/user/'.ssh/authorized_keys'; r,k=cmd('ssh-keygen','-lf',str(p)); keys &= r==0 and '(ED25519)' in k
        r,s=cmd('stat','-c','%a %G','/srv/'+area); perms &= r==0 and s=='2770 '+group
        r,s=cmd('sudo','-l','-U',user)
        if user!='admin16': rules &= r==0 and not bool(re.search(r'\)\s*(?:NOPASSWD:\s*)?ALL\s*$',s,re.M))
        else: rules &= r==0
    add('IDENTITIES','Tres roles y grupos funcionales',roles,'id -gn para admin16, dev16 y audit16', 'PR.AA / AC')
    add('KEYS','Llaves ED25519 por rol',keys,'ssh-keygen -lf en authorized_keys; no se exportan llaves', 'PR.AA / IA')
    add('DIRS','Directorios de área restringidos',perms,'stat: modo 2770 y grupo correspondiente', 'PR.AA / AC')
    add('SUDO','Sudoers: revisión básica',rules,'sudo -l -U; ausencia de ALL irrestricto en roles no administrativos; revisar alcance exacto manualmente', 'PR.AA / AC')
    r,s=cmd('systemctl','is-active','auditd'); a,b=cmd('auditctl','-l'); paths=['/usr/bin/sudo','/etc/passwd','/etc/sudoers','/etc/ssh/sshd_config','/usr/sbin/sshd']; missing=[p for p in paths if not any(re.search(r'(?:-w\s+|-F\s+path=)'+re.escape(p)+r'(?=\s|$)',l) for l in b.splitlines())]
    add('AUDIT','Auditd y reglas básicas activas',r==0 and s=='active' and a==0 and not missing,'auditd='+s+'; reglas faltantes: '+(', '.join(missing) or 'ninguna de las cinco revisadas'), 'DE.CM / AU')
    r,s=cmd('/usr/sbin/ufw','status','verbose'); add('UFW','Firewall activo y entrada denegada por defecto',r==0 and 'Status: active' in s and 'deny (incoming)' in s if r==0 else 'error','ufw status verbose: '+('; '.join(x for x in s.splitlines() if x.startswith(('Status:','Default:'))) or 'sin datos'), 'PR.IR / SC')
    r,s=cmd('findmnt','-n','-o','SOURCE','--mountpoint','/respaldos'); a,b=cmd('lsblk','-ndo','TYPE',s) if r==0 and s.startswith('/dev/') else (1,'')
    add('LUKS','Volumen cifrado montado en /respaldos',r==0 and a==0 and b=='crypt','findmnt y lsblk: '+('dispositivo de tipo '+b if a==0 else 'sin dispositivo cifrado montado'), 'PR.DS / SC')
    if HOST=='bd-16':
        r,s=cmd('curl','--noproxy','*','-k','-sS','-o','/dev/null','--connect-timeout','3','--max-time','5','https://1.1.1.1',timeout=7)
        add('P4','Salida HTTPS a Internet desde BD',True if r in (7,28) else False if r==0 else 'error',f'curl a 1.1.1.1: código {r}; solo acredita esta prueba, no toda la tabla de rutas', 'PR.IR / SC')
        r,s=cmd('systemctl','is-active','cron'); p=pathlib.Path('/etc/cron.d/cloudops-backup'); ok=p.exists() and bool(re.search(r'^\s*0\s+3\s+\*\s+\*\s+\*\s+root\s+/usr/local/sbin/cloudops-backup\.sh',p.read_text(),re.M))
        cmd('grep','-E',r'^\s*0\s+3\s+\*\s+\*\s+\*\s+root\s+/usr/local/sbin/cloudops-backup\.sh','/etc/cron.d/cloudops-backup')
        add('BACKUP-CRON','Respaldo diario programado',r==0 and ok,'cron activo y /etc/cron.d/cloudops-backup a las 03:00 (hora servidor)', 'RC.RP / CP')
        files=list(pathlib.Path('/respaldos/postgresql').glob('*.dump')); latest=max(files,key=lambda p:p.stat().st_mtime) if files else None
        age=(dt.datetime.now().timestamp()-latest.stat().st_mtime)/3600 if latest else -1
        if latest: cmd('stat','-c','%y %s',str(latest))
        r,_=cmd('pg_restore','--list',str(latest)) if latest else (1,'')
        add('BACKUP-FRESH','Respaldo reciente y catálogo legible',bool(latest and 0<=age<=26 and r==0),f'Antigüedad: {age:.1f} h; pg_restore --list: código {r}', 'RC.RP / CP')
        add('RESTORE','Restauración real',None,'Adjuntar evidencia de restauración temporal; no se repite automáticamente', 'RC.RP / CP')
    elif HOST=='web-16':
        r,s=cmd('curl','--noproxy','*','-fsS','--max-time','5','http://127.0.0.1:8080/api/ready')
        try: ready=json.loads(s).get('database')=='connected'
        except (ValueError,AttributeError): ready=False
        add('READY','API y conexión de aplicación a BD',r==0 and ready,'GET /api/ready en loopback: '+('database=connected' if ready else 'no disponible'), 'PR.IR / CP')
        r,s=cmd('curl','--noproxy','*','-k','-fsS','--tlsv1.2','--max-time','5','https://127.0.0.1/api/ready')
        add('TLS','HTTPS local con TLS 1.2 o superior',r==0,'curl HTTPS local con validación de certificado omitida: código '+str(r)+'; confianza pública no comprobada', 'PR.DS / SC')
        add('P1','Inserción y listado desde Internet',None,'Requiere prueba funcional desde cliente externo autenticado', 'PR.IR / SI')
        add('P2','BD sin acceso público',None,'Requiere evidencia EC2 y prueba exterior', 'PR.IR / SC')
        add('P3','Conexión exclusiva del usuario de aplicación',None,'READY acredita conexión; exclusividad requiere pg_hba, SG y prueba negativa', 'PR.AA / AC')
    for id,name,evidence,fw in [('P5','Rechazo efectivo de root y contraseña','Requiere intento controlado desde cliente; configuración SSH se verifica arriba','PR.AA / AC'),('P6','Rechazo de acceso admin sin TOTP','Prueba interactiva controlada; no se generan intentos repetitivos','PR.AA / IA'),('P7','Sudo denegado y registrado','Requiere prueba con usuario restringido y evidencia de auditd','DE.CM / AU'),('P8','Lectura de LUKS cerrado','No cerrar volumen activo durante operación','PR.DS / SC'),('SNAPSHOTS','Snapshots EBS','Verificar estado Completed en consola AWS','RC.RP / CP'),('SG','Security Groups y rutas AWS','Revisión de consola AWS; no se solicitan credenciales IAM','PR.IR / SC')]: add(id,name,None,evidence,fw)
    def relevant(check,t):
        a=t['argv']; tool=pathlib.Path(a[0]).name; id=check['id']
        if id.startswith('SSH-'): return tool=='sshd'
        if id=='MFA': return tool=='sshd' or (tool in ('grep','stat') and ('/etc/pam.d/sshd' in a or str(secret) in a))
        if id=='IDENTITIES': return tool=='id'
        if id=='KEYS': return tool=='ssh-keygen'
        if id=='DIRS': return tool=='stat' and any(x.startswith('/srv/') for x in a)
        if id=='SUDO': return tool=='sudo'
        if id=='AUDIT': return tool=='auditctl' or (tool=='systemctl' and 'auditd' in a)
        if id=='UFW': return tool=='ufw'
        if id=='LUKS': return tool in ('findmnt','lsblk')
        if id=='P4': return tool=='curl' and 'https://1.1.1.1' in a
        if id=='BACKUP-CRON': return (tool=='systemctl' and 'cron' in a) or (tool=='grep' and '/etc/cron.d/cloudops-backup' in a)
        if id=='BACKUP-FRESH': return tool=='pg_restore' or (tool=='stat' and any(x.startswith('/respaldos/') for x in a))
        if id=='READY': return tool=='curl' and 'http://127.0.0.1:8080/api/ready' in a
        if id=='TLS': return tool=='curl' and 'https://127.0.0.1/api/ready' in a
        return False
    for check in checks:
        check['commands']=[{k:v for k,v in t.items() if k!='argv'} for t in TRACE if relevant(check,t)]
    return {'host':HOST,'observed_at':dt.datetime.now(dt.timezone.utc).isoformat(),'checks':checks}

def write(path,obj):
    D.mkdir(mode=0o755,exist_ok=True)
    fd,tmp=tempfile.mkstemp(dir=D); os.close(fd)
    try:
        pathlib.Path(tmp).write_text(json.dumps(obj,ensure_ascii=False),encoding='utf-8'); os.chmod(tmp,0o644); os.replace(tmp,path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)

def pull():
    r,s=cmd('ssh','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile=/etc/cloudops-audit/known_hosts','-o','ConnectTimeout=5','-i','/etc/cloudops-audit/pull_ed25519','audit16@10.16.2.44',timeout=15)
    if r!=0: raise SystemExit('No se pudo obtener evidencia BD-16 (se conserva la anterior)')
    data=json.loads(s)
    if data.get('host')!='bd-16' or not isinstance(data.get('checks'),list): raise SystemExit('Evidencia BD no válida')
    write(D/'bd-16.json',data)

def install():
    if HOST not in ('web-16','bd-16'): raise SystemExit('Host inesperado')
    D.mkdir(mode=0o755,exist_ok=True)
    pathlib.Path('/etc/systemd/system/cloudops-audit.service').write_text('[Unit]\nDescription=CloudOps security evidence\n[Service]\nType=oneshot\nExecStart=/usr/bin/python3 /usr/local/sbin/cloudops-audit.py\n')
    pathlib.Path('/etc/systemd/system/cloudops-audit.timer').write_text('[Unit]\nDescription=Collect CloudOps security evidence every five minutes\n[Timer]\nOnBootSec=30s\nOnUnitActiveSec=5min\nAccuracySec=10s\n[Install]\nWantedBy=timers.target\n')
    subprocess.run(['systemctl','daemon-reload'],check=True); subprocess.run(['systemctl','enable','--now','cloudops-audit.timer'],check=True)
    subprocess.run(['systemctl','start','cloudops-audit.service'],check=True)

if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='--install': install()
    else:
        data=collect(); write(D/'latest.json',data); write(D/(HOST+'.json'),data)
        if HOST=='web-16' and pathlib.Path('/etc/cloudops-audit/pull_ed25519').exists() and pathlib.Path('/etc/cloudops-audit/known_hosts').exists(): pull()
