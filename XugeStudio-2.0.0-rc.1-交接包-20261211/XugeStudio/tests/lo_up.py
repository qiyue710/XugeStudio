"""在新的网络命名空间里启用回环网卡（unshare -Urn 之后只有 lo，且默认关闭）。用于断网测试。"""
import fcntl, socket, struct
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
flags = struct.unpack('16sH', fcntl.ioctl(s, 0x8913, struct.pack('16sH', b'lo', 0)))[1]
fcntl.ioctl(s, 0x8914, struct.pack('16sH', b'lo', flags | 0x1))
print('lo up')
