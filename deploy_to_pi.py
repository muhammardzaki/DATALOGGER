import getpass
import os
import paramiko

host = os.environ.get('PI_HOST', '100.69.154.127')
user = os.environ.get('PI_USER', 'datalogger')
pwd = os.environ.get('PI_PASSWORD') or getpass.getpass(f'Password for {user}@{host}: ')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(host, username=user, password=pwd, timeout=10)
sftp = ssh.open_sftp()

local_base = r'c:\Users\Muh Ammar Dzaki\Documents\DATALOGGER'
remote_base = '/home/datalogger/datalogger'

# 1. Upload backend/app.py
local_app = os.path.join(local_base, 'backend', 'app.py')
remote_app = f'{remote_base}/backend/app.py'
print('Uploading backend/app.py...')
sftp.put(local_app, remote_app)

# 2. Upload frontend/dist
local_dist = os.path.join(local_base, 'frontend', 'dist')
remote_dist = f'{remote_base}/frontend/dist'

for root, dirs, files in os.walk(local_dist):
    rel_dir = os.path.relpath(root, local_dist).replace('\\', '/')
    remote_dir = remote_dist if rel_dir == '.' else f'{remote_dist}/{rel_dir}'
    try:
        sftp.mkdir(remote_dir)
    except IOError:
        pass
    for fname in files:
        l_path = os.path.join(root, fname)
        r_path = f'{remote_dir}/{fname}'
        print(f'Uploading {fname} -> {r_path}')
        sftp.put(l_path, r_path)

sftp.close()

# 3. Restart systemd service
print('Restarting lux-meter.service...')
stdin, stdout, stderr = ssh.exec_command('sudo -S systemctl restart lux-meter.service', get_pty=True)
stdin.write(f'{pwd}\n')
stdin.flush()
exit_code = stdout.channel.recv_exit_status()
print(f'Service restart exit code: {exit_code}')

stdin, stdout, stderr = ssh.exec_command('systemctl is-active lux-meter.service')
status = stdout.read().decode().strip()
print(f'Service is-active: {status}')

stdin, stdout, stderr = ssh.exec_command('journalctl -u lux-meter.service -n 15 --no-pager')
print('Recent service journal logs:')
print(stdout.read().decode())

ssh.close()
print('Deployment finished successfully!')
