# Put Star Chess in Telegram

**School project. Play money only:** stars cannot be bought, sold or exchanged for anything, and the game takes no payments.

Your bot token is a password. Type it only on your server when the setup script asks. Never put it in a chat or in the code.

## 1. Make the bot
In Telegram, open **@BotFather**, send `/newbot`, follow the questions and copy the token.
If you write a bot description, say it is a school project with play money.

## 2. Put the game on your server
You need a Linux server (Ubuntu or Debian is easiest) with ports 80 and 443 free and open.
If you have a domain, point it at the server first. Without one, use the server's public IP.

1. On your computer, in the folder where `star-chess-server.zip` is (replace `SERVER` with your server's IP):

       scp star-chess-server.zip root@SERVER:

2. Log in to the server and start the game:

       ssh root@SERVER
       apt-get update && apt-get install -y unzip curl
       unzip -o star-chess-server.zip -d star-chess
       cd star-chess
       sudo bash server-setup.sh

It asks for your domain (press Enter for chess.d1ha.com), the bot token (typing is hidden) and your Telegram ID (press Enter for now).
It installs Docker if needed, gets HTTPS by itself, and starts again after a reboot.
At the end it prints **the link to paste into @BotFather**.

With only an IP, the link looks like `https://203-0-113-5.sslip.io`. [sslip.io](https://sslip.io) is a free service that turns an IP into a name.

## 3. Connect the Mini App
In @BotFather: `/mybots` > your bot > **Bot Settings** > **Configure Mini App** > enable it and paste the https address.
Do the same under **Menu Button**, so players get a Play button in the chat.

## 4. Make yourself the owner
Open the game from your bot, go to **Profile** and copy your Telegram ID.
On the server run `sudo bash server-setup.sh` again and enter it. Now Profile shows you the owner card with the simulated cut, and `/unlimited` works for you only.

To update the game later, copy a new zip, unzip it over the same folder and run the script again. Players and stars are kept.
