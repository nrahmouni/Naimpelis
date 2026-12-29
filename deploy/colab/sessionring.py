import os
from pathlib import Path
from keyring.backend import KeyringBackend
class Session(KeyringBackend):
    priority=1
    @property
    def file(self):return Path(os.environ['RIFFAN_TMP'])/'oauth'
    def get_password(self,service,username):
        return self.file.read_text() if self.file.exists() else None
    def set_password(self,service,username,password):
        self.file.write_text(password)
    def delete_password(self,service,username):
        self.file.unlink(missing_ok=True)
