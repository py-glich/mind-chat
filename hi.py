import requests

r = requests.post('https://mind-chat-323j.vercel.app/api/chat/message', json={
    'message': 'Wh?',
    'customer': {'name': 'Jane Doe', 'email': 'jane@example.com'}
})
print(r.json())